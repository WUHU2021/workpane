import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'

const eventTable = `CREATE TABLE IF NOT EXISTS workspace_event (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, eventId TEXT NOT NULL UNIQUE,
  workspaceId TEXT NOT NULL, type TEXT NOT NULL, objectId TEXT NOT NULL,
  operation TEXT NOT NULL, revision TEXT, actor TEXT, verified INTEGER NOT NULL,
  at TEXT NOT NULL, requestId TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS workspace_event_scope ON workspace_event(workspaceId,seq);`

function trigger(
  db,
  {
    table,
    kind,
    when,
    workspace,
    object,
    operation,
    revision = 'NULL',
    actor = 'NULL',
    verified = '0',
    request = 'NULL',
    condition = '1',
  },
) {
  db.exec(`CREATE TRIGGER IF NOT EXISTS wp_event_${table}_${when.toLowerCase()} AFTER ${when} ON ${table}
    WHEN (${condition}) AND (${workspace}) IS NOT NULL BEGIN
    INSERT INTO workspace_event(eventId,workspaceId,type,objectId,operation,revision,actor,verified,at,requestId)
    VALUES(lower(hex(randomblob(16))),${workspace},'${kind}',${object},${operation},${revision},${actor},${verified},
      strftime('%Y-%m-%dT%H:%M:%fZ','now'),${request});
    END;`)
}

export function installTaskEvents(db) {
  db.exec(eventTable)
  for (const when of ['INSERT', 'UPDATE']) {
    trigger(db, {
      table: 'reminder',
      kind: 'reminder',
      when,
      workspace:
        'CASE WHEN NEW.taskId IS NULL THEN NEW.workspaceId ELSE (SELECT workspaceId FROM task WHERE id=NEW.taskId) END',
      object: 'NEW.id',
      revision: 'CAST(NEW.version AS TEXT)',
      operation:
        when === 'INSERT'
          ? "'create'"
          : "CASE WHEN NEW.state='cancelled' THEN 'cancel' ELSE 'update' END",
    })
  }
  trigger(db, {
    table: 'task_change',
    kind: 'task',
    when: 'INSERT',
    workspace: '(SELECT workspaceId FROM task WHERE id=NEW.taskId)',
    object: 'NEW.taskId',
    revision: 'CAST(NEW.version AS TEXT)',
    operation:
      "CASE WHEN NEW.version=1 THEN 'create' WHEN json_type(NEW.diff,'$.commentId') IS NOT NULL THEN 'comment' ELSE 'update' END",
    actor: 'NEW.actor',
    verified: 'NEW.verified',
    request: 'NEW.requestId',
  })
  trigger(db, {
    table: 'task',
    kind: 'task',
    when: 'UPDATE',
    workspace: 'OLD.workspaceId',
    object: 'OLD.id',
    operation: "'move_out'",
    condition: 'OLD.workspaceId IS NOT NEW.workspaceId',
  })
  db.exec('DROP TRIGGER IF EXISTS wp_event_notice_update')
  trigger(db, {
    table: 'notice',
    kind: 'notification',
    when: 'INSERT',
    workspace:
      'CASE WHEN NEW.taskId IS NULL THEN (SELECT r.workspaceId FROM reminder r JOIN occurrence o ON o.reminderId=r.id WHERE o.id=NEW.occurrenceId) ELSE (SELECT workspaceId FROM task WHERE id=NEW.taskId) END',
    object: 'NEW.id',
    operation: "'materialize'",
  })
}

const identifier = z.uuid()
const queryInput = z
  .object({
    workspaceId: identifier,
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(40),
    type: z
      .enum([
        'workspace',
        'folder',
        'content',
        'asset',
        'state',
        'context',
        'annotation',
        'task',
        'reminder',
        'notification',
      ])
      .optional(),
    objectId: z.string().max(260).optional(),
  })
  .strict()

export function workspaceChanges(db, Problem) {
  db.exec(
    eventTable +
      `
    CREATE TABLE IF NOT EXISTS change_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS change_checkpoint (
      principal TEXT NOT NULL, workspaceId TEXT NOT NULL, workflow TEXT NOT NULL, version INTEGER NOT NULL,
      seq INTEGER NOT NULL, updatedAt TEXT NOT NULL, PRIMARY KEY(principal,workspaceId,workflow)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS change_checkpoint_log (
      id TEXT PRIMARY KEY, principal TEXT NOT NULL, workspaceId TEXT NOT NULL, workflow TEXT NOT NULL,
      version INTEGER NOT NULL, dispositions TEXT NOT NULL, at TEXT NOT NULL
    ) STRICT;`,
  )
  db.prepare("INSERT OR IGNORE INTO change_meta VALUES ('cursor-secret',?)").run(
    randomBytes(32).toString('hex'),
  )
  const secret = db.prepare("SELECT value FROM change_meta WHERE key='cursor-secret'").get().value
  const core = [
    { table: 'workspace', kind: 'workspace', workspace: 'NEW.id', object: 'NEW.id' },
    { table: 'folder', kind: 'folder', workspace: 'NEW.workspaceId', object: 'NEW.id' },
    {
      table: 'content',
      kind: 'content',
      workspace: 'NEW.workspaceId',
      object: 'NEW.id',
      revision: 'NEW.currentRevision',
    },
    {
      table: 'file_asset',
      kind: 'asset',
      workspace: 'NEW.workspaceId',
      object: '(SELECT contentId FROM revision WHERE id=NEW.revisionId)',
      revision: 'NEW.revisionId',
      insertOnly: true,
    },
    {
      table: 'shared_state',
      kind: 'state',
      workspace: 'NEW.workspaceId',
      object: "NEW.scopeId || ':' || NEW.key",
      revision: 'CAST(NEW.version AS TEXT)',
    },
    {
      table: 'workspace_message',
      kind: 'context',
      workspace: 'NEW.workspaceId',
      object: 'NEW.id',
      insertOnly: true,
    },
    {
      table: 'image_annotation',
      kind: 'annotation',
      workspace: 'NEW.workspaceId',
      object: 'NEW.id',
      revision: 'NEW.revisionId',
      insertOnly: true,
    },
    {
      table: 'inline_review_change',
      kind: 'annotation',
      workspace: 'NEW.workspaceId',
      object: 'NEW.reviewId',
      revision: '(SELECT revisionId FROM inline_review WHERE id=NEW.reviewId)',
      operation: 'NEW.kind',
      actor: 'NEW.actor',
      verified: 'NEW.verified',
      insertOnly: true,
    },
  ]
  for (const entry of core) {
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(entry.table)) {
      continue
    }
    trigger(db, { when: 'INSERT', operation: "'create'", ...entry })
    if (!entry.insertOnly) {
      trigger(db, {
        when: 'UPDATE',
        operation:
          entry.table === 'content'
            ? "CASE WHEN OLD.currentRevision IS NOT NEW.currentRevision THEN 'publish' ELSE 'update' END"
            : "'update'",
        ...entry,
      })
    }
  }
  trigger(db, {
    table: 'folder',
    kind: 'folder',
    when: 'DELETE',
    workspace: 'OLD.workspaceId',
    object: 'OLD.id',
    operation: "'delete'",
  })
  const maximum = () =>
    db.prepare('SELECT coalesce(max(seq),0) AS seq FROM workspace_event').get().seq
  const sign = (value) => createHmac('sha256', secret).update(value).digest('base64url')
  function cursor(workspaceId, after, until = null) {
    const value = Buffer.from(JSON.stringify([workspaceId, after, until])).toString('base64url')
    return value + '.' + sign(value)
  }
  function parseCursor(workspaceId, supplied) {
    if (!supplied) {
      return { after: 0, until: null }
    }
    try {
      const [value, signature, extra] = supplied.split('.')
      if (extra || sign(value) !== signature) {
        throw Error()
      }
      const [scope, after, until] = JSON.parse(Buffer.from(value, 'base64url').toString())
      if (
        scope !== workspaceId ||
        !Number.isSafeInteger(after) ||
        after < 0 ||
        (until !== null && (!Number.isSafeInteger(until) || until < after))
      ) {
        throw Error()
      }
      return { after, until }
    } catch {
      throw new Problem(400, 'Invalid or out-of-scope change cursor. Obtain a fresh snapshot.')
    }
  }
  function changes(raw) {
    const { workspaceId, limit, type, objectId, cursor: input } = queryInput.parse(raw)
    const { after, until } = parseCursor(workspaceId, input)
    const upper = until ?? maximum()
    const rows = db
      .prepare(
        `SELECT * FROM workspace_event WHERE workspaceId=? AND seq>? AND seq<=?
      AND (? IS NULL OR type=?) AND (? IS NULL OR objectId=?) ORDER BY seq LIMIT ?`,
      )
      .all(
        workspaceId,
        after,
        upper,
        type ?? null,
        type ?? null,
        objectId ?? null,
        objectId ?? null,
        limit + 1,
      )
    const more = rows.length > limit
    const events = rows.slice(0, limit)
    return {
      events,
      nextCursor: cursor(workspaceId, more ? events.at(-1).seq : upper, more ? upper : null),
      watermark: cursor(workspaceId, upper),
      hasMore: more,
    }
  }
  const checkpointKey = {
    workspaceId: identifier,
    workflow: z.string().regex(/^[a-z][a-z0-9_.-]{0,79}$/),
  }
  const dispositions = z
    .array(
      z
        .object({
          eventId: z.string().length(32),
          status: z.enum(['processed', 'deferred', 'irrelevant']),
          reason: z.string().trim().min(1).max(300).optional(),
        })
        .strict(),
    )
    .max(100)
  const at = () => new Date().toISOString()
  const readCheckpoint = (principal, { workspaceId, workflow }) =>
    db
      .prepare(
        'SELECT seq,version,updatedAt FROM change_checkpoint WHERE principal=? AND workspaceId=? AND workflow=?',
      )
      .get(principal, workspaceId, workflow)
  return {
    changes,
    timeline(raw) {
      const { offset = 0, ...filters } = raw
      const page = z.number().int().min(0).max(100000).parse(offset)
      const { workspaceId, type, objectId, limit } = queryInput.parse(filters)
      const rows = db
        .prepare(
          `SELECT * FROM workspace_event WHERE workspaceId=? AND (? IS NULL OR type=?) AND
        (? IS NULL OR objectId=?) ORDER BY seq DESC LIMIT ? OFFSET ?`,
        )
        .all(
          workspaceId,
          type ?? null,
          type ?? null,
          objectId ?? null,
          objectId ?? null,
          limit + 1,
          page,
        )
      return { events: rows.slice(0, limit), nextOffset: rows.length > limit ? page + limit : null }
    },
    watermark: (scope) => cursor(scope, maximum()),
    snapshotProof(scope, watermark) {
      return sign('snapshot:' + scope + ':' + watermark)
    },
    ingest(pull) {
      if (!pull) {
        return
      }
      let position = Number(
        db.prepare("SELECT value FROM change_meta WHERE key='task-position'").get()?.value ?? 0,
      )
      for (;;) {
        const entries = pull(position)
        if (!entries.length) {
          return
        }
        db.exec('BEGIN IMMEDIATE')
        try {
          const insert =
            db.prepare(`INSERT OR IGNORE INTO workspace_event(eventId,workspaceId,type,objectId,operation,revision,actor,verified,at,requestId)
            VALUES(?,?,?,?,?,?,?,?,?,?)`)
          for (const e of entries) {
            insert.run(
              e.eventId,
              e.workspaceId,
              e.type,
              e.objectId,
              e.operation,
              e.revision,
              e.actor,
              e.verified,
              e.at,
              e.requestId,
            )
          }
          position = entries.at(-1).seq
          db.prepare(
            "INSERT INTO change_meta VALUES ('task-position',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
          ).run(String(position))
          db.exec('COMMIT')
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      }
    },
    checkpoint(principal, raw) {
      const { workspaceId, workflow } = z.object(checkpointKey).strict().parse(raw)
      const saved = readCheckpoint(principal, { workspaceId, workflow })
      return {
        version: saved?.version ?? 0,
        cursor: cursor(workspaceId, saved?.seq ?? 0),
        updatedAt: saved?.updatedAt ?? null,
      }
    },
    advance(principal, raw) {
      const input = z
        .object({
          ...checkpointKey,
          expectedVersion: z.number().int().nonnegative(),
          cursor: z.string().max(512),
          dispositions,
          baseline: z
            .object({ proof: z.string().length(43), reason: z.string().trim().min(1).max(300) })
            .strict()
            .optional(),
        })
        .strict()
        .parse(raw)
      db.exec('BEGIN IMMEDIATE')
      try {
        const { workspaceId, workflow } = input
        const saved = readCheckpoint(principal, input)
        const version = (saved?.version ?? 0) + 1
        if (input.expectedVersion !== version - 1) {
          throw new Problem(409, 'Checkpoint version conflict')
        }
        const from = saved?.seq ?? 0
        const to = parseCursor(workspaceId, input.cursor).after
        if ((input.baseline ? to < from : to <= from) || to > maximum()) {
          throw new Problem(400, 'Checkpoint must advance to a valid cursor.')
        }
        const required = db
          .prepare(
            'SELECT eventId FROM workspace_event WHERE workspaceId=? AND seq>? AND seq<=? ORDER BY seq LIMIT 101',
          )
          .all(workspaceId, from, to)
        if (
          input.baseline &&
          (saved ||
            input.dispositions.length ||
            input.baseline.proof !== sign('snapshot:' + workspaceId + ':' + input.cursor))
        ) {
          throw new Problem(409, 'A verified initial snapshot is required to establish a baseline.')
        }
        if (
          !input.baseline &&
          (required.length !== input.dispositions.length ||
            required.some(
              ({ eventId }, i) =>
                eventId !== input.dispositions[i].eventId ||
                (input.dispositions[i].status !== 'processed' && !input.dispositions[i].reason),
            ))
        ) {
          throw new Problem(409, 'Record a disposition for each intervening event in order.')
        }
        const time = at()
        db.prepare(
          `INSERT INTO change_checkpoint VALUES(?,?,?,?,?,?) ON CONFLICT(principal,workspaceId,workflow)
          DO UPDATE SET version=excluded.version,seq=excluded.seq,updatedAt=excluded.updatedAt`,
        ).run(principal, workspaceId, workflow, version, to, time)
        db.prepare('INSERT INTO change_checkpoint_log VALUES(?,?,?,?,?,?,?)').run(
          randomUUID(),
          principal,
          workspaceId,
          workflow,
          version,
          JSON.stringify(input.baseline ? { baseline: input.baseline.reason } : input.dispositions),
          time,
        )
        db.exec('COMMIT')
        return { version, cursor: cursor(workspaceId, to), updatedAt: time }
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}
