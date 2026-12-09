import { Temporal } from '@js-temporal/polyfill'
import { installTaskEvents } from '../workspace-changes.js'
import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { Problem } from '../store.js'
import { transaction } from '../organization.js'
import {
  centerList,
  deviceInput,
  deviceRevoke,
  noteInput,
  preferences,
  receiptInput,
  reminderCancel,
  parseReminderCommand,
  taskCreate,
  taskList,
  taskUpdate,
} from './inputs.js'
import { dateToday, instant, quietEnd } from './time.js'
import { migrateOccurrences, scheduleAfter } from './occurrences.js'
import { nextOccurrence } from './recurrence.js'
import { resolveTaskLifecycle } from './lifecycle.js'
import { newPushKeys, validateSubscription } from './push.js'

const closed = new Set(['completed', 'cancelled'])
const pageSize = 40
const limitDay = 86_400_000
const minute = 60_000
const parse = JSON.parse
const encode = JSON.stringify

export function openTaskStore(
  directory,
  { workspace, validateReference, now = Date.now, webHiddenWorkspaces = new Set() },
) {
  const db = new DatabaseSync(join(directory, 'tasks.sqlite'))
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS task (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, workspaceId TEXT, title TEXT NOT NULL,
      description TEXT NOT NULL, state TEXT NOT NULL, priority TEXT NOT NULL, assignee TEXT,
      due TEXT, dueAt INTEGER, deferred TEXT, deferUntil INTEGER, refs TEXT NOT NULL,
      version INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, completedAt INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS task_owner ON task(owner,workspaceId,state,updatedAt);
    CREATE TABLE IF NOT EXISTS task_comment (
      id TEXT PRIMARY KEY, taskId TEXT NOT NULL REFERENCES task(id), actor TEXT NOT NULL,
      verified INTEGER NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS task_comment_task ON task_comment(taskId,at);
    CREATE TABLE IF NOT EXISTS task_change (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, taskId TEXT NOT NULL REFERENCES task(id), actor TEXT NOT NULL,
      verified INTEGER NOT NULL, requestId TEXT NOT NULL, at INTEGER NOT NULL, version INTEGER NOT NULL, diff TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS task_change_task ON task_change(taskId,seq);
    CREATE TABLE IF NOT EXISTS task_command (
      owner TEXT NOT NULL, requestId TEXT NOT NULL, digest TEXT NOT NULL, result TEXT NOT NULL,
      PRIMARY KEY(owner,requestId)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS reminder (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, taskId TEXT REFERENCES task(id), version INTEGER NOT NULL,
      state TEXT NOT NULL, schedule TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS reminder_owner ON reminder(owner,taskId,updatedAt);
    CREATE TABLE IF NOT EXISTS occurrence (
      id TEXT PRIMARY KEY, reminderId TEXT NOT NULL REFERENCES reminder(id), version INTEGER NOT NULL,
      scheduledAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL, state TEXT NOT NULL, startedAt INTEGER,
      UNIQUE(reminderId,version)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS occurrence_due ON occurrence(state,scheduledAt);
    CREATE TABLE IF NOT EXISTS notice (
      id TEXT PRIMARY KEY, occurrenceId TEXT UNIQUE NOT NULL REFERENCES occurrence(id), owner TEXT NOT NULL,
      taskId TEXT REFERENCES task(id), title TEXT NOT NULL, level TEXT NOT NULL, overrideQuiet INTEGER NOT NULL,
      createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL, openedAt INTEGER, acknowledgedAt INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS notice_owner ON notice(owner,createdAt);
    CREATE TABLE IF NOT EXISTS notice_body (
      noticeId TEXT PRIMARY KEY REFERENCES notice(id), body TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS device (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, endpoint TEXT UNIQUE NOT NULL, subscription TEXT NOT NULL,
      active INTEGER NOT NULL, createdAt INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS device_owner ON device(owner,active);
    CREATE TABLE IF NOT EXISTS attempt (
      noticeId TEXT NOT NULL REFERENCES notice(id), deviceId TEXT NOT NULL REFERENCES device(id),
      state TEXT NOT NULL, availableAt INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 0,
      fence TEXT, leaseUntil INTEGER, startedAt INTEGER, acceptedAt INTEGER, status INTEGER,
      PRIMARY KEY(noticeId,deviceId)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS attempt_due ON attempt(state,availableAt);
    CREATE TABLE IF NOT EXISTS delivery_log (
      seq INTEGER PRIMARY KEY, noticeId TEXT NOT NULL, deviceId TEXT NOT NULL, attemptNumber INTEGER NOT NULL,
      state TEXT NOT NULL, at INTEGER NOT NULL, status INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS delivery_log_notice ON delivery_log(noticeId,seq);
    CREATE TABLE IF NOT EXISTS task_preferences (owner TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS task_config (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `)
  if (!db.prepare("SELECT 1 FROM pragma_table_info('reminder') WHERE name='workspaceId'").get()) {
    db.exec('ALTER TABLE reminder ADD COLUMN workspaceId TEXT')
  }
  migrateOccurrences(db)
  installTaskEvents(db)
  db.function('workspace_in_navigation', (id) => Number(!webHiddenWorkspaces.has(id)))
  const settings = (owner) =>
    parse(
      db.prepare('SELECT value FROM task_preferences WHERE owner=?').get(owner)?.value ||
        '{"zone":"UTC","quietStart":null,"quietEnd":null}',
    )
  const task = (owner, id, scope) => {
    const row = db.prepare('SELECT * FROM task WHERE owner=? AND id=?').get(owner, id)
    if (!row || (scope && scope !== row.workspaceId)) {
      throw new Problem(404, '任务不存在。')
    }
    if (row.workspaceId) {
      workspace(row.workspaceId)
    }
    return row
  }
  const details = (row) => {
    const { owner, refs, deferred, due, ...rest } = row
    return { ...rest, references: parse(refs), due: parse(due), deferred: parse(deferred) }
  }
  const reminder = (owner, id, scope) => {
    const row = db.prepare('SELECT * FROM reminder WHERE owner=? AND id=?').get(owner, id)
    if (!row) {
      throw new Problem(404, '提醒不存在。')
    }
    if (row.taskId) {
      task(owner, row.taskId, scope)
    } else if (scope && row.workspaceId !== scope) {
      throw new Problem(404, '提醒不存在。')
    }
    return row
  }
  const versionCheck = (row, expected) => {
    if (row.version !== expected) {
      throw new Problem(409, '这条记录已经更新。请载入最新版本后重试；你的草稿仍保留。')
    }
  }
  // Commit the business operation and retry receipt together so a replay cannot repeat effects.
  function command(actor, name, input, change) {
    const digest = createHash('sha256')
      .update(encode(actor.workspace ? [name, actor.workspace, input] : [name, input]))
      .digest('hex')
    return transaction(db, () => {
      const replay = db
        .prepare('SELECT digest,result FROM task_command WHERE owner=? AND requestId=?')
        .get(actor.auditId ?? actor.id, input.requestId)
      if (replay) {
        if (replay.digest !== digest) {
          throw new Problem(409, '操作编号已被使用。')
        }
        return parse(replay.result)
      }
      const result = change()
      db.prepare('INSERT INTO task_command VALUES (?,?,?,?)').run(
        actor.auditId ?? actor.id,
        input.requestId,
        digest,
        encode(result),
      )
      return result
    })
  }
  function stopOccurrences(reference, id) {
    const where = reference === 'task' ? 'r.taskId=?' : 'r.id=?'
    db.prepare(
      `UPDATE occurrence SET state='cancelled' WHERE state='scheduled' AND reminderId IN
      (SELECT r.id FROM reminder r WHERE ${where})`,
    ).run(id)
    db.prepare(
      `UPDATE attempt SET state='cancelled' WHERE state='pending' AND noticeId IN (
      SELECT n.id FROM notice n JOIN occurrence o ON o.id=n.occurrenceId
      JOIN reminder r ON r.id=o.reminderId WHERE ${where})`,
    ).run(id)
  }
  function validateTask(input, existing, validateRefs) {
    if (
      input.workspaceId &&
      input.workspaceId !== existing?.workspaceId &&
      workspace(input.workspaceId).status === 'archived'
    ) {
      throw new Problem(409, '此工作空间已归档。')
    }
    if (validateRefs) {
      for (const ref of input.references) {
        validateReference(ref)
      }
    }
    const dueAt = input.due?.type === 'time' ? instant(input.due.when, 'due.when') : null
    const deferUntil = input.deferred ? instant(input.deferred, 'deferred') : null
    if (input.state === 'deferred' && (!deferUntil || deferUntil <= now())) {
      throw new Problem(400, '请选择未来的延期时间。')
    }
    return { dueAt, deferUntil }
  }
  function addHistory(actor, input, saved, diff) {
    const at = saved.updatedAt
    if (input.note) {
      const commentId = randomUUID()
      db.prepare('INSERT INTO task_comment VALUES (?,?,?,?,?,?)').run(
        commentId,
        saved.id,
        actor.auditId ?? actor.id,
        Number(actor.verified),
        input.note,
        at,
      )
      diff.commentId = commentId
    }
    db.prepare(
      'INSERT INTO task_change(taskId,actor,verified,requestId,at,version,diff) VALUES (?,?,?,?,?,?,?)',
    ).run(
      saved.id,
      actor.auditId ?? actor.id,
      Number(actor.verified),
      input.requestId,
      at,
      saved.version,
      encode(diff),
    )
  }
  function writeTask(actor, raw, action) {
    const input = (
      action === 'create' ? taskCreate : action === 'comment' ? noteInput : taskUpdate
    ).parse(raw)
    return command(actor, 'task-' + action, input, () => {
      const old = input.id ? task(actor.id, input.id, actor.workspace) : null
      if (old) {
        versionCheck(old, input.expectedVersion)
      }
      const at = now()
      const { id, requestId, expectedVersion, note, ...changes } = input
      const result = {
        ...(old
          ? details(old)
          : {
              id: randomUUID(),
              workspaceId: null,
              description: '',
              state: 'open',
              priority: 'normal',
              due: null,
              deferred: null,
              assignee: null,
              references: [],
              createdAt: at,
              completedAt: null,
            }),
        ...changes,
        updatedAt: at,
        version: (old?.version ?? 0) + 1,
      }
      const lifecycle = resolveTaskLifecycle(result, {
        previous: old,
        updatesDeferred: Object.hasOwn(input, 'deferred'),
        now: at,
      })
      result.deferred = lifecycle.deferred
      const candidateForValidation =
        lifecycle.stateForValidation === result.state
          ? result
          : { ...result, state: lifecycle.stateForValidation }
      Object.assign(
        result,
        validateTask(candidateForValidation, old, Object.hasOwn(input, 'references')),
      )
      result.completedAt = lifecycle.completedAt
      db.prepare(
        `INSERT INTO task VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET workspaceId=excluded.workspaceId,title=excluded.title,description=excluded.description,
        state=excluded.state,priority=excluded.priority,assignee=excluded.assignee,due=excluded.due,dueAt=excluded.dueAt,
        deferred=excluded.deferred,deferUntil=excluded.deferUntil,refs=excluded.refs,version=excluded.version,
        updatedAt=excluded.updatedAt,completedAt=excluded.completedAt`,
      ).run(
        result.id,
        actor.id,
        result.workspaceId,
        result.title,
        result.description,
        result.state,
        result.priority,
        result.assignee,
        encode(result.due),
        result.dueAt,
        encode(result.deferred),
        result.deferUntil,
        encode(result.references),
        result.version,
        result.createdAt,
        at,
        result.completedAt,
      )
      if (!closed.has(old?.state) && closed.has(result.state)) {
        stopOccurrences('task', result.id)
        db.prepare(
          `UPDATE reminder SET state='cancelled',version=version+1,generation=generation+1,updatedAt=? WHERE taskId=? AND state IN ('active','paused')`,
        ).run(at, result.id)
      }
      const previous = old && details(old)
      const diff = {}
      for (const field of [
        'workspaceId',
        'title',
        'description',
        'state',
        'priority',
        'assignee',
        'due',
        'deferred',
        'references',
      ]) {
        if (!previous || encode(previous[field]) !== encode(result[field])) {
          diff[field] = { from: previous?.[field] ?? null, to: result[field] }
        }
      }
      addHistory(actor, input, result, diff)
      return result
    })
  }
  const activeSlot = (id) =>
    db
      .prepare(
        `SELECT id,scheduledAt,expiresAt FROM occurrence
    WHERE reminderId=? AND state='scheduled' ORDER BY version DESC LIMIT 1`,
      )
      .get(id) ?? null
  function updatePlanState(before, state, at, invalidate = true) {
    const updated = {
      id: before.id,
      version: before.version + 1,
      generation: before.generation + Number(invalidate),
      state,
    }
    db.prepare('UPDATE reminder SET state=?,version=?,generation=?,updatedAt=? WHERE id=?').run(
      state,
      updated.version,
      updated.generation,
      at,
      before.id,
    )
    return updated
  }
  function controlReminder(actor, input, before, at) {
    const schedule = parse(before.schedule)
    if (!schedule.recurrence) {
      throw new Problem(409, '此操作仅适用于重复提醒。')
    }
    if (before.taskId && closed.has(task(actor.id, before.taskId, actor.workspace).state)) {
      throw new Problem(409, '关联任务已关闭。')
    }
    const slot = activeSlot(before.id)
    if (input.action === 'pause' && before.state === 'active' && slot) {
      stopOccurrences('reminder', before.id)
      const updated = updatePlanState(before, 'paused', at)
      return {
        id: updated.id,
        version: updated.version,
        state: updated.state,
        nextOccurrence: null,
      }
    }
    if (input.action === 'resume' && before.state === 'paused') {
      if (nextOccurrence(schedule, at) === null) {
        throw new Problem(409, '这个计划已经没有未来的提醒。')
      }
      const updated = updatePlanState(before, 'active', at)
      const next = scheduleAfter(db, updated, schedule, at)
      return {
        id: updated.id,
        version: updated.version,
        state: updated.state,
        nextOccurrence: next,
      }
    }
    if (input.action === 'skip' && before.state === 'active' && slot) {
      db.prepare("UPDATE occurrence SET state='skipped' WHERE id=?").run(slot.id)
      const updated = updatePlanState(before, 'active', at, false)
      const next = scheduleAfter(db, updated, schedule, Math.max(at, slot.scheduledAt))
      return {
        id: updated.id,
        version: updated.version,
        state: updated.state,
        nextOccurrence: next,
      }
    }
    throw new Problem(409, '提醒当前状态不支持此操作。')
  }
  function writeReminder(actor, raw, cancel = false) {
    const input = cancel ? reminderCancel.parse(raw) : parseReminderCommand(raw)
    return command(actor, cancel ? 'reminder-cancel' : 'reminder-save', input, () => {
      const before = input.id ? reminder(actor.id, input.id, actor.workspace) : null
      if (before) {
        versionCheck(before, input.expectedVersion)
      }
      const at = now()
      if (cancel) {
        stopOccurrences('reminder', before.id)
        const updated = updatePlanState(before, 'cancelled', at)
        return { id: updated.id, version: updated.version, state: updated.state }
      }
      if (input.action) {
        return controlReminder(actor, input, before, at)
      }
      const linked = input.taskId ? task(actor.id, input.taskId, actor.workspace) : null
      if (linked && closed.has(linked.state)) {
        throw new Problem(409, '请先重新打开任务。')
      }
      if (before && input.taskId !== before.taskId) {
        throw new Problem(400, '已有提醒的关联任务不可变更。')
      }
      if (linked && input.workspaceId !== undefined && input.workspaceId !== linked.workspaceId) {
        throw new Problem(400, '关联提醒继承任务归属。')
      }
      const standaloneScope = linked
        ? null
        : input.workspaceId === undefined
          ? before
            ? before.workspaceId
            : (actor.workspace ?? null)
          : input.workspaceId
      if (actor.workspace && !linked && standaloneScope !== actor.workspace) {
        throw new Problem(403, '提醒必须留在授权的工作空间。')
      }
      if (
        standaloneScope &&
        workspace(standaloneScope).status === 'archived' &&
        (!before || standaloneScope !== before.workspaceId)
      ) {
        throw new Problem(409, '此工作空间已归档。')
      }
      const schedule = { ...input.schedule }
      if (before) {
        const original = parse(before.schedule)
        if (schedule.recurrence === undefined && original.recurrence) {
          schedule.recurrence = original.recurrence
        }
        if (schedule.body === undefined && original.body !== undefined) {
          schedule.body = original.body
        }
      }
      // Date bounds are checked before creating a generation or invalidating its predecessor.
      const scheduledAt = nextOccurrence(schedule, at)
      if (scheduledAt === null || scheduledAt >= at + 5 * 366 * limitDay) {
        throw new Problem(400, '下次提醒时间必须在未来五年内。')
      }
      const id = before?.id ?? randomUUID()
      const version = (before?.version ?? 0) + 1
      const generation = (before?.generation ?? 0) + 1
      if (before) {
        stopOccurrences('reminder', id)
      }
      db.prepare(
        `INSERT INTO reminder (id,owner,taskId,version,state,schedule,createdAt,updatedAt,workspaceId,generation)
        VALUES (?,?,?,?,'active',?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,
        generation=excluded.generation,state='active',schedule=excluded.schedule,updatedAt=excluded.updatedAt,workspaceId=excluded.workspaceId`,
      ).run(
        id,
        actor.id,
        input.taskId,
        version,
        encode(schedule),
        at,
        at,
        standaloneScope,
        generation,
      )
      const next = scheduleAfter(db, { id, generation }, schedule, at)
      return { id, version, state: 'active', nextOccurrence: next }
    })
  }
  db.function('task_local_date', { deterministic: true }, dateToday)
  db.function('task_due_bucket', (due, dueAt, at, zone) => {
    const value = due && parse(due)
    if (!value) {
      return 'none'
    }
    const date = value.type === 'date' ? value.date : dateToday(dueAt, zone)
    const today = dateToday(at, zone)
    if (date < today || (value.type === 'time' && dueAt < at)) {
      return 'overdue'
    }
    if (date === today) {
      return 'today'
    }
    return date <= Temporal.PlainDate.from(today).add({ days: 7 }).toString() ? 'week' : 'future'
  })
  function listTasks(actor, raw) {
    const query = taskList.parse(raw)
    const at = now()
    const where = ['owner=?']
    const args = [actor.id]
    if (query.workspace === 'personal') {
      where.push('workspaceId IS NULL')
    } else if (query.workspace) {
      workspace(query.workspace)
      where.push('workspaceId=?')
      args.push(query.workspace)
    } else if (actor.webNavigation) {
      where.push('workspace_in_navigation(workspaceId)')
    }
    if (query.view === 'focus') {
      where.push(
        "(state='waiting_user' OR (state IN ('open','in_progress') AND (dueAt IS NULL AND json_extract(due,'$.type') IS NULL OR priority='high' OR task_due_bucket(due,dueAt,?,?) IN ('today','overdue'))) OR (state='deferred' AND deferUntil<=?))",
      )
      args.push(at, query.zone, at)
    }
    if (query.state) {
      where.push('state=?')
      args.push(query.state)
    }
    if (query.priority) {
      where.push('priority=?')
      args.push(query.priority)
    }
    if (query.time) {
      where.push(
        query.time === 'week'
          ? "task_due_bucket(due,dueAt,?,?) IN ('today','week')"
          : 'task_due_bucket(due,dueAt,?,?)=?',
      )
      args.push(at, query.zone)
      if (query.time !== 'week') {
        args.push(query.time)
      }
    }
    // Keep date-only deadlines on their stated day and place timed deadlines
    // on the viewer-local day before comparing their exact instants.
    const rows = db
      .prepare(
        `SELECT task.*,
      (SELECT count(*) FROM task_comment c WHERE c.taskId=task.id) AS commentCount,
      (SELECT count(*) FROM reminder r JOIN occurrence o ON o.reminderId=r.id
        WHERE r.taskId=task.id AND r.state='active' AND r.generation=o.generation AND o.state='scheduled') AS reminderCount
      FROM task WHERE ${where.join(' AND ')}
      ORDER BY CASE WHEN dueAt IS NOT NULL THEN task_local_date(dueAt, ?) ELSE json_extract(due,'$.date') END ASC NULLS LAST,
        dueAt ASC NULLS LAST,workspaceId ASC NULLS LAST,updatedAt DESC,id LIMIT ? OFFSET ?`,
      )
      .all(...args, query.zone, pageSize + 1, query.offset)
    return {
      items: rows.slice(0, pageSize).map(details),
      hasMore: rows.length > pageSize,
      selected: query.selected ? taskDetails(actor, query.selected) : null,
    }
  }
  function taskDetails(actor, id) {
    return {
      task: details(task(actor.id, id, actor.workspace)),
      comments: db
        .prepare(
          'SELECT id, actor,verified,note,at FROM task_comment WHERE taskId=? ORDER BY at DESC,rowid DESC LIMIT 100',
        )
        .all(id),
      changes: db
        .prepare(
          'SELECT seq,actor,verified,at,version,diff FROM task_change WHERE taskId=? ORDER BY seq DESC LIMIT 40',
        )
        .all(id)
        .map((row) => ({ ...row, diff: parse(row.diff) })),
    }
  }
  function listCenter(actor, raw) {
    const query = centerList.parse(raw)
    if (query.task) {
      task(actor.id, query.task, actor.workspace)
    }
    const scope = query.workspace
    if (scope && scope !== 'personal') {
      workspace(scope)
    }
    const workspaceColumn = 'CASE WHEN r.taskId IS NULL THEN r.workspaceId ELSE t.workspaceId END'
    const scopeFilter =
      (scope === 'personal'
        ? `AND (${workspaceColumn}) IS NULL`
        : scope
          ? `AND (${workspaceColumn})=?`
          : actor.webNavigation
            ? `AND workspace_in_navigation(${workspaceColumn})`
            : '') +
      (query.source === 'task'
        ? ' AND t.id IS NOT NULL'
        : query.source === 'standalone'
          ? ' AND t.id IS NULL'
          : '')
    const scopeArgs = scope && scope !== 'personal' ? [scope] : []
    const planView =
      query.view === 'upcoming'
        ? "AND ((r.state='active' AND o.state='scheduled' AND o.scheduledAt>?) OR r.state='paused')"
        : query.view === 'history'
          ? "AND (r.state<>'paused' AND (o.state IN ('cancelled','expired','skipped') OR r.state='cancelled'))"
          : query.view === 'inbox'
            ? 'AND 0'
            : ''
    const planArgs = query.view === 'upcoming' ? [now()] : []
    const plans = db
      .prepare(
        `SELECT r.id,r.taskId,r.version,r.state,r.schedule,CASE WHEN r.taskId IS NULL THEN r.workspaceId ELSE t.workspaceId END AS workspaceId,
      o.id AS occurrenceId,o.state AS runState,o.scheduledAt,o.expiresAt
      FROM reminder r JOIN occurrence o ON o.reminderId=r.id LEFT JOIN task t ON t.id=r.taskId
      WHERE r.owner=? AND (? IS NULL OR r.taskId=?) ${scopeFilter}
      AND (? IS NULL OR json_extract(r.schedule,'$.level')=?)
      ${planView}
      AND o.version=(SELECT max(newer.version) FROM occurrence newer WHERE newer.reminderId=r.id)
      ORDER BY (o.state='scheduled') DESC,CASE WHEN o.state='scheduled' THEN o.scheduledAt END, r.updatedAt DESC,r.id LIMIT ? OFFSET ?`,
      )
      .all(
        actor.id,
        query.task ?? null,
        query.task ?? null,
        ...scopeArgs,
        query.level ?? null,
        query.level ?? null,
        ...planArgs,
        pageSize + 1,
        query.offset,
      )
    const noticeQuery = `SELECT n.id,n.taskId,n.title,nb.body,n.level,n.createdAt,n.expiresAt,n.openedAt,n.acknowledgedAt,CASE WHEN r.taskId IS NULL THEN r.workspaceId ELSE t.workspaceId END AS workspaceId,
      o.scheduledAt,o.startedAt,r.id AS reminderId,r.version AS reminderVersion,CASE WHEN r.generation=o.generation THEN r.state ELSE 'superseded' END AS reminderState
      FROM notice n JOIN occurrence o ON o.id=n.occurrenceId JOIN reminder r ON r.id=o.reminderId
      LEFT JOIN task t ON t.id=n.taskId LEFT JOIN notice_body nb ON nb.noticeId=n.id`
    const noticeDetails = (row) => ({
      ...row,
      attempts: db
        .prepare(
          'SELECT deviceId,state,count,status,acceptedAt,startedAt,availableAt FROM attempt WHERE noticeId=?',
        )
        .all(row.id),
      deliveryLog: db
        .prepare(
          'SELECT deviceId,attemptNumber,state,status,at FROM delivery_log WHERE noticeId=? ORDER BY seq DESC LIMIT 60',
        )
        .all(row.id),
    })
    const attention = 'n.openedAt IS NULL AND n.acknowledgedAt IS NULL'
    const noticeView =
      query.view === 'inbox'
        ? ' AND (' + attention + ')'
        : query.view === 'upcoming'
          ? ' AND 0'
          : ''
    const count = db
      .prepare(
        `SELECT count(*) AS count FROM notice n JOIN occurrence o ON o.id=n.occurrenceId JOIN reminder r ON r.id=o.reminderId LEFT JOIN task t ON t.id=n.taskId
      WHERE n.owner=? AND (? IS NULL OR n.taskId=?) ${scopeFilter} AND (? IS NULL OR n.level=?) AND (${attention})`,
      )
      .get(
        actor.id,
        query.task ?? null,
        query.task ?? null,
        ...scopeArgs,
        query.level ?? null,
        query.level ?? null,
      ).count
    const noticeOrder = ''
    const recent = db
      .prepare(
        noticeQuery +
          ` WHERE n.owner=? AND (? IS NULL OR n.taskId=?) ${scopeFilter}
      AND (? IS NULL OR n.level=?) ${noticeView} ORDER BY ${noticeOrder} n.createdAt DESC,n.id LIMIT ? OFFSET ?`,
      )
      .all(
        actor.id,
        query.task ?? null,
        query.task ?? null,
        ...scopeArgs,
        query.level ?? null,
        query.level ?? null,
        pageSize + 1,
        query.offset,
      )
    const selected =
      query.selected &&
      db
        .prepare(
          noticeQuery +
            ' WHERE n.owner=? AND n.id=?' +
            (actor.workspace
              ? ' AND (CASE WHEN r.taskId IS NULL THEN r.workspaceId ELSE t.workspaceId END)=?'
              : ''),
        )
        .get(actor.id, query.selected, ...(actor.workspace ? [actor.workspace] : []))
    return {
      attentionCount: count,
      plans: plans.slice(0, pageSize).map(planDetails),
      history: recent.slice(0, pageSize).map(noticeDetails),
      hasMore: plans.length > pageSize || recent.length > pageSize,
      selected: selected ? noticeDetails(selected) : null,
    }
  }
  function planDetails(row) {
    const { occurrenceId, generation, owner, ...plan } = row
    const next =
      plan.state === 'active' && plan.runState === 'scheduled'
        ? { id: occurrenceId, scheduledAt: plan.scheduledAt, expiresAt: plan.expiresAt }
        : null
    return { ...plan, schedule: parse(plan.schedule), nextOccurrence: next }
  }
  function receipt(actor, raw) {
    const { id, event } = receiptInput.parse(raw)
    const column = event === 'opened' ? 'openedAt' : 'acknowledgedAt'
    const scope = actor.workspace
      ? `AND occurrenceId IN (
      SELECT o.id FROM occurrence o JOIN reminder r ON r.id=o.reminderId LEFT JOIN task t ON t.id=r.taskId
      WHERE CASE WHEN r.taskId IS NULL THEN r.workspaceId ELSE t.workspaceId END=?)`
      : ''
    if (
      !db
        .prepare(
          `UPDATE notice SET ${column}=coalesce(${column},?) WHERE owner=? AND id=? ${scope}`,
        )
        .run(now(), actor.id, id, ...(actor.workspace ? [actor.workspace] : [])).changes
    ) {
      throw new Problem(404, '通知不存在。')
    }
    return { id }
  }
  function register(actor, raw) {
    const subscription = validateSubscription(deviceInput.parse(raw))
    const endpointKey = createHash('sha256').update(subscription.endpoint).digest('hex')
    return transaction(db, () => {
      const previous = db.prepare('SELECT * FROM device WHERE endpoint=?').get(endpointKey)
      if (previous && previous.owner !== actor.id) {
        throw new Problem(409, '请先在原账号撤销这个设备。')
      }
      if (previous?.active && previous.subscription === encode(subscription)) {
        return { id: previous.id }
      }
      if (
        !previous?.active &&
        db.prepare('SELECT count(*) AS count FROM device WHERE owner=? AND active=1').get(actor.id)
          .count >= 12
      ) {
        throw new Problem(409, '最多可注册 12 台设备。')
      }
      const id = previous?.id ?? randomUUID()
      db.prepare(
        `INSERT INTO device VALUES (?,?,?,?,1,?) ON CONFLICT(id) DO UPDATE SET subscription=excluded.subscription,active=1`,
      ).run(id, actor.id, endpointKey, encode(subscription), now())
      return { id }
    })
  }
  function revoke(actor, raw) {
    const { id } = deviceRevoke.parse(raw)
    return transaction(db, () => {
      if (
        !db
          .prepare("UPDATE device SET active=0,subscription='{}' WHERE owner=? AND id=?")
          .run(actor.id, id).changes
      ) {
        throw new Problem(404, '设备不存在。')
      }
      db.prepare("UPDATE attempt SET state='cancelled' WHERE deviceId=? AND state='pending'").run(
        id,
      )
      return { id }
    })
  }
  function keys() {
    const query = db.prepare("SELECT value FROM task_config WHERE key='vapid'")
    const cached = query.get()
    if (cached) {
      return parse(cached.value)
    }
    return transaction(db, () => {
      const previous = query.get()
      if (previous) {
        return parse(previous.value)
      }
      const pair = newPushKeys()
      db.prepare("INSERT INTO task_config VALUES ('vapid',?)").run(encode(pair))
      return pair
    })
  }

  function materialize(pushEnabled) {
    const at = now()
    return transaction(db, () => {
      const ready = db
        .prepare(
          `SELECT o.*,r.owner,r.taskId,r.schedule FROM occurrence o
        JOIN reminder r ON r.id=o.reminderId
        WHERE o.state='scheduled' AND o.scheduledAt<=? AND r.state='active' AND r.generation=o.generation
        ORDER BY o.scheduledAt LIMIT 100`,
        )
        .all(at)
      let materialized = 0
      for (const item of ready) {
        const schedule = parse(item.schedule)
        const expired =
          item.expiresAt <= at || (schedule.recurrence && at - item.scheduledAt >= 5 * minute)
        db.prepare('UPDATE occurrence SET state=?,startedAt=? WHERE id=?').run(
          expired ? 'expired' : 'materialized',
          expired ? null : at,
          item.id,
        )
        if (schedule.recurrence) {
          scheduleAfter(db, { id: item.reminderId, generation: item.generation }, schedule, at)
        }
        if (expired) {
          continue
        }
        const { level, title, body, pushInformation, overrideQuiet } = schedule
        const id = randomUUID()
        db.prepare('INSERT INTO notice VALUES (?,?,?,?,?,?,?,?,?,NULL,NULL)').run(
          id,
          item.id,
          item.owner,
          item.taskId,
          title,
          level,
          Number(overrideQuiet),
          at,
          item.expiresAt,
        )
        if (body) {
          db.prepare('INSERT INTO notice_body (noticeId,body) VALUES (?,?)').run(id, body)
        }
        if (pushEnabled && (level !== 'information' || pushInformation)) {
          db.prepare(
            `INSERT INTO attempt (noticeId,deviceId,state,availableAt)
            SELECT ?,id,'pending',? FROM device WHERE owner=? AND active=1`,
          ).run(id, at, item.owner)
        }
        materialized++
      }
      const stale = db
        .prepare("SELECT * FROM attempt WHERE state='sending' AND leaseUntil<=?")
        .all(at)
      for (const row of stale) {
        db.prepare(
          "UPDATE attempt SET state='uncertain',fence=NULL,leaseUntil=NULL WHERE noticeId=? AND deviceId=?",
        ).run(row.noticeId, row.deviceId)
        log(row, 'uncertain', null, at)
      }
      db.prepare(
        `UPDATE attempt SET state='expired' WHERE state='pending' AND noticeId IN
        (SELECT id FROM notice WHERE expiresAt<=?)`,
      ).run(at)
      return materialized
    })
  }
  function log(row, state, status, at) {
    db.prepare(
      'INSERT INTO delivery_log(noticeId,deviceId,attemptNumber,state,at,status) VALUES (?,?,?,?,?,?)',
    ).run(row.noticeId, row.deviceId, row.count, state, at, status)
  }
  function claim() {
    const at = now()
    return transaction(db, () => {
      const candidates = db
        .prepare(
          `SELECT a.*,n.taskId,n.title,nb.body,n.level,n.overrideQuiet,n.expiresAt,n.owner,d.subscription,d.active,
        r.state AS reminderState,r.generation AS reminderVersion,o.generation AS occurrenceVersion,t.state AS taskState,r.schedule,o.scheduledAt
        FROM attempt a JOIN notice n ON n.id=a.noticeId JOIN device d ON d.id=a.deviceId
        JOIN occurrence o ON o.id=n.occurrenceId JOIN reminder r ON r.id=o.reminderId
        LEFT JOIN task t ON t.id=n.taskId LEFT JOIN notice_body nb ON nb.noticeId=n.id
        WHERE a.state='pending' AND a.availableAt<=? ORDER BY a.availableAt LIMIT 100`,
        )
        .all(at)
      for (const row of candidates) {
        const terminal =
          row.expiresAt <= at
            ? 'expired'
            : !row.active ||
                row.reminderState !== 'active' ||
                row.reminderVersion !== row.occurrenceVersion ||
                closed.has(row.taskState)
              ? 'cancelled'
              : null
        const release = !terminal && !row.overrideQuiet ? quietEnd(at, settings(row.owner)) : at
        if (terminal || release > at) {
          const schedule = !terminal && parse(row.schedule)
          const next = schedule?.recurrence ? nextOccurrence(schedule, row.scheduledAt) : null
          const supersededByQuiet = next !== null && next <= release
          db.prepare(
            'UPDATE attempt SET state=?,availableAt=? WHERE noticeId=? AND deviceId=?',
          ).run(
            terminal || (release >= row.expiresAt || supersededByQuiet ? 'expired' : 'pending'),
            release,
            row.noticeId,
            row.deviceId,
          )
          continue
        }
        const fence = randomUUID()
        db.prepare(
          `UPDATE attempt SET state='sending',fence=?,leaseUntil=?,startedAt=?,count=count+1
          WHERE noticeId=? AND deviceId=?`,
        ).run(fence, at + 30_000, at, row.noticeId, row.deviceId)
        row.count++
        log(row, 'sending', null, at)
        return { ...row, fence, subscription: parse(row.subscription) }
      }
      return null
    })
  }
  function settle(row, result) {
    const at = now()
    const { status = null } = result
    return transaction(db, () => {
      const retryAt = at + Math.max(2000, result.delay || 0)
      const eligible =
        result.state !== 'retry' ||
        db
          .prepare(
            `SELECT 1 FROM notice n
        JOIN occurrence o ON o.id=n.occurrenceId JOIN reminder r ON r.id=o.reminderId
        JOIN device d ON d.id=?
        WHERE n.id=? AND r.state='active' AND r.generation=o.generation AND d.active=1`,
          )
          .get(row.deviceId, row.noticeId)
      const state =
        result.state === 'retry'
          ? !eligible
            ? 'cancelled'
            : row.count >= 3
              ? 'failed'
              : retryAt >= row.expiresAt
                ? 'expired'
                : 'pending'
          : result.state
      const changed = db
        .prepare(
          `UPDATE attempt SET state=?,status=?,acceptedAt=?,availableAt=?,fence=NULL,leaseUntil=NULL
        WHERE noticeId=? AND deviceId=? AND state='sending' AND fence=?`,
        )
        .run(
          state,
          status,
          state === 'accepted' ? at : null,
          state === 'pending' ? retryAt : at,
          row.noticeId,
          row.deviceId,
          row.fence,
        )
      if (!changed.changes) {
        return
      }
      log(row, state === 'pending' ? 'retry' : state, status, at)
      if (result.deactivate) {
        // A concurrently refreshed subscription with different keys must stay active.
        const updated = db
          .prepare("UPDATE device SET active=0,subscription='{}' WHERE id=? AND subscription=?")
          .run(row.deviceId, encode(row.subscription))
        if (updated.changes) {
          db.prepare(
            "UPDATE attempt SET state='cancelled' WHERE deviceId=? AND state='pending'",
          ).run(row.deviceId)
        }
      }
    })
  }

  return {
    listTasks,
    taskDetails,
    listCenter,
    reminderDetails(actor, id) {
      const row = reminder(actor.id, id, actor.workspace)
      const occurrence = db
        .prepare(
          'SELECT id AS occurrenceId,scheduledAt,expiresAt,state AS runState FROM occurrence WHERE reminderId=? ORDER BY version DESC LIMIT 1',
        )
        .get(id)
      return planDetails({
        ...row,
        ...occurrence,
        workspaceId: row.taskId
          ? task(actor.id, row.taskId, actor.workspace).workspaceId
          : row.workspaceId,
      })
    },
    pullChanges: (seq) =>
      db.prepare('SELECT * FROM workspace_event WHERE seq>? ORDER BY seq LIMIT 250').all(seq),
    taskScopeCounts(actor) {
      const visible = actor.webNavigation ? 'AND workspace_in_navigation(workspaceId)' : ''
      const rows = db
        .prepare(
          `SELECT coalesce(workspaceId,'personal') AS scope,count(*) AS n FROM task
        WHERE owner=? AND state NOT IN ('completed','cancelled') ${visible} GROUP BY workspaceId`,
        )
        .all(actor.id)
      return Object.fromEntries(rows.map((row) => [row.scope, row.n]))
    },
    receipt,
    keys,
    materialize,
    claim,
    settle,
    getPreferences: (actor) => settings(actor.id),
    hasPreferences: (actor) =>
      Boolean(db.prepare('SELECT 1 FROM task_preferences WHERE owner=?').get(actor.id)),
    setPreferences(actor, raw) {
      const value = preferences.parse(raw)
      transaction(db, () => {
        db.prepare(
          'INSERT INTO task_preferences VALUES (?,?) ON CONFLICT(owner) DO UPDATE SET value=excluded.value',
        ).run(actor.id, encode(value))
        // Reevaluate quiet-hour deferrals using the updated preferences, keeping rate-limit backoff.
        db.prepare(
          `UPDATE attempt SET availableAt=? WHERE state='pending' AND count=0 AND noticeId IN
          (SELECT id FROM notice WHERE owner=?)`,
        ).run(now(), actor.id)
      })
      return value
    },
    register,
    revoke,
    devices(actor) {
      return db
        .prepare(
          'SELECT id,createdAt FROM device WHERE owner=? AND active=1 ORDER BY createdAt DESC',
        )
        .all(actor.id)
    },
    writeTask,
    writeReminder,
    close: () => db.close(),
  }
}
