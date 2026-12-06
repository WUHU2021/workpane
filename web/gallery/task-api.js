import { timeProblem } from '../tasks/time-problem.js'

const ignoredFields = ['requestId', 'expectedVersion', 'id']
const updateFields = (record, input) =>
  Object.assign(
    record,
    Object.fromEntries(Object.entries(input).filter(([key]) => !ignoredFields.includes(key))),
  )

const closed = (task) => ['completed', 'cancelled'].includes(task.state)
const inWorkspace = (item, scope) => !scope || (item.workspaceId || 'personal') === scope

function taskList({ tasks, comments }, query) {
  const state = query.get('state')
  const workspace = query.get('workspace')
  const priority = query.get('priority')
  const openOnly = query.get('view') === 'focus'
  const selected = tasks.find((task) => task.id === query.get('selected'))
  const items = tasks.filter(
    (task) =>
      (!state || task.state === state) &&
      inWorkspace(task, workspace) &&
      (!priority || task.priority === priority) &&
      (!openOnly || !closed(task)),
  )
  return {
    items,
    hasMore: false,
    selected: selected
      ? { task: selected, comments: comments.get(selected.id) ?? [], changes: [] }
      : null,
  }
}

function center({ notices, plans }, query) {
  const view = query.get('view')
  const scope = query.get('workspace')
  const task = query.get('task')
  const level = query.get('level')
  const matches = (record) => inWorkspace(record, scope) && (!task || record.taskId === task)
  const all = notices.filter((notice) => matches(notice) && (!level || notice.level === level))
  const unread = all.filter((entry) => !entry.openedAt && !entry.acknowledgedAt)
  let history = all
  if (view === 'upcoming') {
    history = []
  }
  if (view === 'inbox') {
    history = unread
  }
  return {
    attentionCount: unread.length,
    history,
    plans:
      view === 'upcoming' ? plans.filter(matches).filter((plan) => plan.state !== 'cancelled') : [],
    selected: notices.find((notice) => notice.id === query.get('selected')) ?? null,
    hasMore: false,
    scheduler: { lastTickAt: Date.now() },
  }
}

function writeTask({ tasks, plans }, input, create) {
  const task = create
    ? {
        id: crypto.randomUUID(),
        state: 'open',
        priority: 'normal',
        createdAt: Date.now(),
        references: [],
        commentCount: 0,
        reminderCount: 0,
        version: 0,
      }
    : tasks.find((record) => record.id === input.id)
  if (!task) {
    return null
  }
  updateFields(task, input)
  task.version++
  task.updatedAt = Date.now()
  if (create) {
    tasks.unshift(task)
  }
  if (closed(task)) {
    for (const plan of plans.filter((record) => record.taskId === task.id)) {
      plan.state = 'cancelled'
      plan.runState = 'cancelled'
    }
  }
  return task
}

function comment({ tasks, comments }, input) {
  const task = tasks.find((record) => record.id === input.id)
  if (!task) {
    return null
  }
  const list = comments.get(task.id) ?? []
  list.unshift({
    id: crypto.randomUUID(),
    actor: 'Demo',
    verified: false,
    note: input.note,
    at: Date.now(),
  })
  comments.set(task.id, list)
  task.commentCount = list.length
  task.version++
  return task
}

function setPlanDates(plan, scheduledAt) {
  plan.scheduledAt = scheduledAt
  plan.expiresAt = plan.scheduledAt + 4 * 3600000
  plan.nextOccurrence = {
    id: plan.nextOccurrence?.id ?? crypto.randomUUID(),
    scheduledAt: plan.scheduledAt,
    expiresAt: plan.expiresAt,
  }
}

function reminderInstant(input, existing) {
  const when = input.schedule?.when ?? existing?.schedule?.when
  if (!when) {
    return null
  }
  const timing = timeProblem(when)
  return timing.ambiguous && !when.fold ? null : (timing.instant ?? null)
}

function reminder({ plans }, input, cancel) {
  const existing = plans.find((record) => record.id === input.id)
  if (cancel && !existing) {
    return null
  }
  const scheduledAt = reminderInstant(input, existing)
  if (scheduledAt === null) {
    return null
  }
  const plan = existing ?? { id: crypto.randomUUID(), version: 0 }
  updateFields(plan, input)
  plan.state = cancel ? 'cancelled' : (input.state ?? 'active')
  plan.runState = plan.state === 'active' ? 'scheduled' : plan.state
  setPlanDates(plan, scheduledAt)
  plan.version++
  if (!existing) {
    plans.unshift(plan)
  }
  return plan
}

function receipt({ notices }, input) {
  const note = notices.find((record) => record.id === input.id)
  if (note) {
    note[input.event === 'opened' ? 'openedAt' : 'acknowledgedAt'] = Date.now()
  }
  return note ?? null
}

function counts({ workspaces, tasks }) {
  return Object.fromEntries(
    workspaces.map(({ id }) => [
      id,
      tasks.filter((task) => task.workspaceId === id && !closed(task)).length,
    ]),
  )
}

export function createTaskRoutes(data) {
  const state = {
    ...data,
    comments: new Map(),
    preferences: { zone: 'UTC', quietStart: null, quietEnd: null },
  }
  return {
    reads: {
      tasks: (query) => taskList(state, query),
      notifications: (query) => center(state, query),
      'reminders/item': (query) => state.plans.find(({ id }) => id === query.get('id')),
      'task-settings': () => ({
        preferences: state.preferences,
        preferencesSaved: true,
        devices: [],
        publicKey: null,
      }),
      'task-workspaces': () => ({ items: state.workspaces, hasMore: false }),
      'task-scope-counts': () => counts(state),
    },
    writes: {
      'tasks/create': (input) => writeTask(state, input, true),
      'tasks/update': (input) => writeTask(state, input, false),
      'tasks/comment': (input) => comment(state, input),
      'reminders/save': (input) => reminder(state, input, false),
      'reminders/cancel': (input) => reminder(state, input, true),
      'notifications/receipt': (input) => receipt(state, input),
      'task-settings': (input) => {
        state.preferences = input
        return input
      },
    },
  }
}
