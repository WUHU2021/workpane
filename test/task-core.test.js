import assert from 'node:assert/strict'
import { createECDH, randomBytes, randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import https from 'node:https'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { openTaskStore } from '../src/tasks/store.js'
import { taskScheduler } from '../src/tasks/browser.js'
import { newPushKeys, pushTransport } from '../src/tasks/push.js'
import { instant, quietEnd } from '../src/tasks/time.js'

const owner = { id: 'fixture-one', verified: true }
const other = { id: 'fixture-two', verified: false }
const workspaceId = randomUUID()
const local = (ms, zone = 'UTC') => ({ local: new Date(ms).toISOString().slice(0, 19), zone })
const fakeDevice = (client = createECDH('prime256v1')) => {
  client.generateKeys()
  return {
    endpoint: 'https://web.push.apple.com/' + randomUUID(),
    keys: {
      p256dh: client.getPublicKey().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  }
}
function fixture(t, at = Date.UTC(2026, 11, 2, 12), workspaces = [workspaceId]) {
  const dir = mkdtempSync(join(tmpdir(), 'workpane-task-test-'))
  let clock = at
  const open = () =>
    openTaskStore(dir, {
      workspace: (id) => {
        assert.ok(workspaces.includes(id))
        return { id, status: 'active' }
      },
      validateReference: () => {},
      now: () => clock,
    })
  let store = open()
  t.after(() => {
    store.close()
    rmSync(dir, { force: true, recursive: true })
  })
  return {
    get store() {
      return store
    },
    advance(ms) {
      clock += ms
    },
    get now() {
      return clock
    },
    reopen() {
      store.close()
      store = open()
    },
  }
}
const createTask = (store, withScope = false) =>
  store.writeTask(
    owner,
    {
      title: 'Synthetic action',
      workspaceId: withScope ? workspaceId : null,
      requestId: randomUUID(),
    },
    'create',
  )
const makeSchedule = (at, level = 'normal', options = {}) => ({
  title: 'Synthetic reminder',
  when: local(at),
  level,
  ...options,
})
const addReminder = (store, at, { taskId = null, level = 'normal', ...options } = {}) =>
  store.writeReminder(owner, {
    taskId,
    requestId: randomUUID(),
    schedule: makeSchedule(at, level, options),
  })

test('task scope, expected versions, audit, atomic completion/comment, reminder cancellation and restart', (t) => {
  const ctx = fixture(t)
  const { store } = ctx
  const task = createTask(store, true)
  createTask(store)
  assert.equal(store.listTasks(owner, {}).items.length, 2)
  assert.deepEqual(
    store.listTasks(owner, { workspace: workspaceId }).items.map((t) => t.id),
    [task.id],
  )
  assert.equal(store.listTasks(other, {}).items.length, 0)
  assert.throws(() => store.taskDetails(other, task.id), /任务不存在/)
  const requestId = randomUUID()
  const due = { type: 'date', date: '2026-12-03', zone: 'UTC' }
  const deferred = local(ctx.now + 3600_000)
  store.writeTask(
    owner,
    { id: task.id, expectedVersion: 1, requestId, state: 'deferred', due, deferred },
    'update',
  )
  assert.equal(store.listTasks(owner, { workspace: workspaceId }).items.length, 0)
  assert.equal(store.listTasks(owner, { view: 'all', time: 'week' }).items[0].id, task.id)
  assert.throws(
    () =>
      store.writeTask(
        owner,
        { id: task.id, expectedVersion: 1, requestId: randomUUID(), state: 'open' },
        'update',
      ),
    /已经更新/,
  )
  addReminder(store, ctx.now + 60_000, { taskId: task.id })
  addReminder(store, ctx.now + 120_000, { taskId: task.id })
  const complete = {
    id: task.id,
    requestId: randomUUID(),
    expectedVersion: 2,
    state: 'completed',
    note: '合成素材，未执行真实操作',
  }
  const done = store.writeTask(owner, complete, 'update')
  assert.deepEqual(done.due, due)
  assert.equal(done.deferred, null)
  assert.deepEqual(store.writeTask(owner, complete, 'update'), done)
  assert.throws(
    () => store.writeTask(owner, { ...complete, note: '不同操作' }, 'update'),
    /操作编号/,
  )
  assert.deepEqual(
    store.listCenter(owner, { task: task.id }).plans.map((row) => row.runState),
    ['cancelled', 'cancelled'],
  )
  ctx.reopen()
  const saved = ctx.store.taskDetails(owner, task.id)
  assert.equal(saved.task.state, 'completed')
  assert.equal(saved.comments.length, 1)
  assert.equal(saved.comments[0].verified, 1)
  assert.deepEqual(
    saved.changes.map((change) => change.version),
    [3, 2, 1],
  )
  ctx.store.writeTask(
    owner,
    { id: task.id, requestId: randomUUID(), expectedVersion: 3, state: 'open' },
    'update',
  )
  ctx.advance(3610_000)
  assert.equal(ctx.store.materialize(true), 0)
})

test('task lists order deadlines before pagination and group equal or missing deadlines by workspace', (t) => {
  const first = '00000000-0000-4000-8000-000000000001'
  const second = '00000000-0000-4000-8000-000000000002'
  const { store } = fixture(t, undefined, [first, second])
  const create = (title, workspaceId, due, priority = 'normal') =>
    store.writeTask(owner, { title, workspaceId, due, priority, requestId: randomUUID() }, 'create')
  const date = (day) => ({ type: 'date', date: day, zone: 'America/Los_Angeles' })
  const timed = (value) => ({ type: 'time', when: { local: value, zone: 'UTC' } })
  create('Later high priority', first, date('2027-01-08'), 'high')
  create('No date, second', second, null, 'high')
  create('Equal date, second', second, date('2026-12-10'))
  create('No date, first', first, null)
  create('Equal date, first', first, date('2026-12-10'))
  create('Earlier local day', second, timed('2026-12-10T03:00'))
  create('Second time on same day', first, timed('2026-12-10T22:00'))
  create('First time on same day', second, timed('2026-12-10T16:00'))
  const query = { view: 'all', zone: 'America/Los_Angeles' }
  const order = [
    'Earlier local day',
    'First time on same day',
    'Second time on same day',
    'Equal date, first',
    'Equal date, second',
    'Later high priority',
    'No date, first',
    'No date, second',
  ]
  assert.deepEqual(
    store.listTasks(owner, query).items.map((task) => task.title),
    order,
  )
  assert.deepEqual(
    store.listTasks(owner, { ...query, offset: 3 }).items.map((task) => task.title),
    order.slice(3),
  )
})

test('user wall time stays fixed and calendar filters follow the viewer zone', (t) => {
  const { store } = fixture(t, Date.parse('2026-12-11T01:00:00Z'))
  const task = store.writeTask(
    owner,
    {
      title: 'Date-only fixture',
      requestId: randomUUID(),
      due: { type: 'date', date: '2026-12-10', zone: 'UTC' },
    },
    'create',
  )
  assert.equal(
    store.listTasks(owner, { time: 'today', zone: 'America/Los_Angeles' }).items[0].id,
    task.id,
  )
  assert.equal(store.listTasks(owner, { time: 'overdue', zone: 'UTC' }).items[0].id, task.id)
  const reminder = store.writeReminder(owner, {
    taskId: null,
    requestId: randomUUID(),
    schedule: {
      title: 'Agent in local time',
      level: 'information',
      when: { local: '2026-12-11T09:00', zone: 'America/Los_Angeles' },
    },
  })
  const saved = store.reminderDetails(owner, reminder.id)
  assert.equal(saved.scheduledAt, Date.parse('2026-12-11T17:00:00Z'))
  assert.equal(saved.schedule.when.zone, 'America/Los_Angeles')
})

test('time-zone gaps and folds, quiet hours, versioned rescheduling, late expiration and bounded ordered retry', (t) => {
  assert.throws(() => instant({ local: '2026-03-08T02:30', zone: 'America/Los_Angeles' }), /不存在/)
  const fold = { local: '2026-11-01T01:30', zone: 'America/Los_Angeles' }
  assert.throws(() => instant(fold), /出现两次/)
  assert.equal(
    instant({ ...fold, fold: 'later' }) - instant({ ...fold, fold: 'earlier' }),
    3600_000,
  )
  assert.equal(
    quietEnd(Date.UTC(2026, 11, 2, 23), { zone: 'UTC', quietStart: '22:00', quietEnd: '07:00' }),
    Date.UTC(2026, 11, 3, 7),
  )
  const ctx = fixture(t)
  const { store } = ctx
  store.register(owner, fakeDevice())
  assert.throws(
    () =>
      store.register(owner, {
        ...fakeDevice(),
        endpoint: 'https://web.push.apple.com.invalid/path',
      }),
    /尚未启用/,
  )
  const plan = addReminder(store, ctx.now + 1000)
  const move = {
    id: plan.id,
    requestId: randomUUID(),
    expectedVersion: 1,
    taskId: null,
    schedule: makeSchedule(ctx.now + 3000),
  }
  assert.equal(store.writeReminder(owner, move).version, 2)
  ctx.advance(2000)
  assert.equal(store.materialize(true), 0)
  ctx.advance(1000)
  assert.equal(store.materialize(true), 1)
  assert.equal(store.materialize(true), 0)
  for (let count = 1; count <= 3; count++) {
    const attempt = store.claim()
    assert.equal(attempt.count, count)
    assert.equal(store.claim(), null)
    store.settle(attempt, { state: 'retry', status: 429, delay: 3000 })
    assert.equal(store.claim(), null)
    ctx.advance(3000)
  }
  const result = store.listCenter(owner, {}).history[0]
  assert.equal(result.attempts[0].state, 'failed')
  assert.deepEqual(
    result.deliveryLog.map((item) => item.state),
    ['failed', 'sending', 'retry', 'sending', 'retry', 'sending'],
  )
  const expired = addReminder(store, ctx.now + 1000, { level: 'time_sensitive' })
  ctx.advance(1000_000)
  store.materialize(true)
  assert.equal(
    store.listCenter(owner, {}).plans.find((candidate) => candidate.id === expired.id).runState,
    'expired',
  )
})

test('claim fencing, uncertain on restart, close while retrying, and independent confirmation', (t) => {
  const ctx = fixture(t)
  const first = ctx.store
  const task = createTask(first)
  const registration = first.register(owner, fakeDevice())
  addReminder(first, ctx.now + 1000)
  addReminder(first, ctx.now + 2000, { taskId: task.id })
  ctx.advance(1000)
  first.materialize(true)
  const claim = first.claim()
  ctx.reopen()
  assert.equal(ctx.store.claim(), null)
  ctx.advance(30_000)
  assert.equal(ctx.store.materialize(true), 1)
  const second = ctx.store.claim()
  assert.equal(second.taskId, task.id)
  ctx.store.writeTask(
    owner,
    { id: task.id, requestId: randomUUID(), expectedVersion: 1, state: 'completed' },
    'update',
  )
  ctx.store.settle(second, { state: 'retry', status: 429 })
  ctx.store.settle(claim, { state: 'accepted', status: 201 }) // Late fenced result is ignored.
  const history = ctx.store.listCenter(owner, {}).history
  assert.equal(history.find((item) => item.id === claim.noticeId).attempts[0].state, 'uncertain')
  assert.equal(history.find((item) => item.id === second.noticeId).attempts[0].state, 'cancelled')
  ctx.store.receipt(owner, { id: claim.noticeId, event: 'opened' })
  ctx.store.receipt(owner, { id: claim.noticeId, event: 'acknowledged' })
  const selected = ctx.store.listCenter(owner, { selected: claim.noticeId }).selected
  assert.ok(selected.openedAt && selected.acknowledgedAt)
  assert.throws(
    () => ctx.store.receipt(other, { id: claim.noticeId, event: 'opened' }),
    /通知不存在/,
  )
  ctx.store.revoke(owner, registration)
  assert.equal(ctx.store.devices(owner).length, 0)
})

test('four levels send encrypted Web Push with distinct headers through the running scheduler', async (t) => {
  const f = fixture(t)
  const { store } = f
  const client = createECDH('prime256v1')
  const subscription = fakeDevice(client)
  store.register(owner, subscription)
  // Use the transport's existing encryption dependency to decrypt as the synthetic recipient.
  const require = createRequire(import.meta.url)
  const { decrypt } = createRequire(require.resolve('web-push'))('http_ece')
  const sent = []
  t.mock.method(https, 'request', (options, onResponse) => {
    const request = new EventEmitter()
    request.write = (ciphertext) => {
      const encoding = options.headers['Content-Encoding']
      const payload = JSON.parse(
        decrypt(ciphertext, {
          version: encoding,
          privateKey: client,
          authSecret: subscription.keys.auth,
        }).toString(),
      )
      sent.push({ headers: options.headers, payload, bytes: ciphertext.length })
    }
    request.end = () => {
      const response = Object.assign(new EventEmitter(), { statusCode: 201, headers: {} })
      onResponse(response)
      response.emit('end')
    }
    return request
  })
  const task = createTask(store)
  const due = f.now + 2000
  const title = '接孩子放学'
  const body = '17:15 从北门出发，记得带雨伞。'
  addReminder(store, due, { level: 'information' })
  addReminder(store, due, { level: 'information', pushInformation: true })
  addReminder(store, due, { title, body, taskId: task.id })
  addReminder(store, due, { level: 'time_sensitive' })
  // The most expensive JSON escapes still fit within the Web Push message limit.
  addReminder(store, due, {
    level: 'alarm',
    title: '\u0001'.repeat(240),
    body: '\u0001'.repeat(320),
  })
  const worker = taskScheduler(
    store,
    pushTransport({ ...newPushKeys(), subject: 'https://workpane.test' }),
    { interval: 10, now: () => f.now },
  )
  f.advance(2000)
  try {
    const deadline = Date.now() + 5000
    while (sent.length < 4 && Date.now() < deadline) {
      await delay(20)
    }
  } finally {
    await worker.close()
  }
  const { history } = store.listCenter(owner, {})
  assert.equal(history.length, 5)
  assert.equal(sent.length, 4)
  assert.equal(
    history.flatMap((item) => item.attempts).filter((item) => item.state === 'accepted').length,
    4,
  )
  const expected = {
    information: ['low', 86400],
    normal: ['normal', 7200],
    time_sensitive: ['high', 900],
    alarm: ['high', 300],
  }
  for (const [level, [urgency, ttl]] of Object.entries(expected)) {
    const { headers, payload, bytes } = sent.find((item) => item.payload.level === level)
    assert.equal(headers.Urgency, urgency)
    assert.equal(Number(headers.TTL), ttl)
    assert.equal(headers['Content-Encoding'], 'aes128gcm')
    assert.ok(bytes < 4096)
    const notice = history.find((item) => item.id === payload.id)
    const url = notice.taskId
      ? '/tasks?task=' + notice.taskId + '&notice=' + notice.id
      : '/notifications?notice=' + notice.id
    assert.deepEqual(payload, {
      id: notice.id,
      level,
      url,
      title: notice.title,
      ...(notice.body ? { body: notice.body } : {}),
    })
    t.diagnostic(
      JSON.stringify({
        level,
        urgency: headers.Urgency,
        ttl: Number(headers.TTL),
        encoding: headers['Content-Encoding'],
        bytes,
        ...(level === 'normal' ? { payload } : {}),
      }),
    )
  }
  const normal = sent.find((item) => item.payload.level === 'normal').payload
  assert.equal(normal.title, title)
  assert.equal(normal.body, body)

  addReminder(store, f.now + 1000, { level: 'time_sensitive' })
  f.advance(61_000)
  const delayedWorker = taskScheduler(
    store,
    pushTransport({ ...newPushKeys(), subject: 'https://workpane.test' }),
    { interval: 10, now: () => f.now },
  )
  try {
    const deadline = Date.now() + 1000
    while (sent.length < 5 && Date.now() < deadline) {
      await delay(10)
    }
    assert.equal(Number(sent[4]?.headers.TTL), 840)
    t.diagnostic('Time Sensitive sent 60 s late with TTL 840')
  } finally {
    await delayedWorker.close()
  }
})

test('reminder updates preserve an omitted body and existing notices keep the occurrence snapshot', (t) => {
  const f = fixture(t)
  let time = f.now + 1000
  const plan = addReminder(f.store, time, { body: 'Original body' })
  f.advance(1000)
  f.store.materialize(false)
  f.reopen()
  function update(options) {
    time += 1000
    f.store.writeReminder(owner, {
      id: plan.id,
      expectedVersion: f.store.reminderDetails(owner, plan.id).version,
      taskId: null,
      requestId: randomUUID(),
      schedule: makeSchedule(time, 'normal', options),
    })
    return f.store.reminderDetails(owner, plan.id)
  }
  assert.equal(update({}).schedule.body, 'Original body')
  assert.equal(update({ body: '' }).schedule.body, '')
  f.advance(2000)
  f.store.materialize(false)
  assert.deepEqual(
    f.store.listCenter(owner, {}).history.map((item) => item.body),
    [null, 'Original body'],
  )
})

test('service worker presents reminder previews and navigates only to recognized destinations', async () => {
  const { readFile } = await import('node:fs/promises')
  const { runInNewContext } = await import('node:vm')
  const code = await readFile(new URL('../public/push-sw.js', import.meta.url), 'utf8')
  const callbacks = new Map()
  const shown = []
  const opened = []
  const self = {
    location: { origin: 'https://workpane.test' },
    registration: { showNotification: async (...args) => shown.push(args) },
    clients: { matchAll: async () => [], openWindow: async (url) => opened.push(url) },
    addEventListener: (name, fn) => callbacks.set(name, fn),
  }
  const cache = new Map()
  const caches = { open: async () => cache, match: async (key) => cache.get(key) }
  cache.put = async (key, value) => cache.set(key, value)
  runInNewContext(code, { self, URL, caches, Response })
  const id = randomUUID()
  const link = '/tasks?task=' + randomUUID() + '&notice=' + id
  async function trigger(type, fields) {
    let work
    callbacks.get(type)({
      ...fields,
      waitUntil: (promise) => {
        work = promise
      },
    })
    await work
  }
  await trigger('push', {
    data: {
      json: () => ({ url: link, id, level: 'alarm', title: '接孩子放学', body: '走北门。' }),
    },
  })
  assert.equal(shown[0][0], '接孩子放学')
  assert.deepEqual(
    { ...shown[0][1] },
    { body: '走北门。', icon: '/workpane-192.png', tag: id, data: link },
  )
  await trigger('push', {
    data: { json: () => ({ url: '/notifications?notice=' + id, title: '交表' }) },
  })
  assert.equal(shown[1][0], '交表')
  assert.ok(!Object.hasOwn(shown[1][1], 'body'))
  await trigger('push', { data: { json: () => ({ url: 'https://external.test' }) } })
  assert.equal(shown[2][0], 'Workpane')
  await trigger('message', {
    data: { type: 'workpane.notification.locale', fallbackTitle: 'Reminder' },
  })
  await trigger('push', {})
  assert.equal(shown[3][0], 'Reminder')
  assert.equal(shown[2][1].data, '/notifications')
  assert.ok(!Object.hasOwn(shown[2][1], 'body'))
  await trigger('notificationclick', { notification: { data: link, close() {} } })
  await trigger('notificationclick', {
    notification: { data: 'https://external.test', close() {} },
  })
  assert.deepEqual(opened, ['https://workpane.test' + link, 'https://workpane.test/notifications'])
})

test('Notification inbox counts, scope and pagination remain accurate beyond one page', (t) => {
  const f = fixture(t)
  const s = f.store
  for (let i = 0; i < 45; i++) {
    addReminder(s, f.now + 1000, {
      level: i === 0 ? 'alarm' : 'information',
      confirmAlarm: i === 0,
    })
  }
  const future = addReminder(s, f.now + 100000)
  const cancelled = addReminder(s, f.now + 100000)
  s.writeReminder(
    owner,
    { id: cancelled.id, expectedVersion: cancelled.version, requestId: randomUUID() },
    true,
  )
  f.advance(2000)
  s.materialize(false)
  const inbox = s.listCenter(owner, { view: 'inbox' })
  assert.equal(inbox.attentionCount, 45)
  assert.equal(inbox.history.length, 40)
  assert.equal(inbox.hasMore, true)
  assert.equal(inbox.plans.length, 0)
  const second = s.listCenter(owner, { view: 'inbox', offset: 40 })
  assert.equal(second.history.length, 5)
  const all = [...inbox.history, ...second.history]
  const info = all.find((x) => x.level === 'information')
  const alarm = all.find((x) => x.level === 'alarm')
  s.receipt(owner, { id: info.id, event: 'opened' })
  s.receipt(owner, { id: alarm.id, event: 'opened' })
  assert.equal(s.listCenter(owner, { view: 'inbox' }).attentionCount, 43)
  s.receipt(owner, { id: alarm.id, event: 'acknowledged' })
  assert.equal(s.listCenter(owner, { view: 'inbox' }).attentionCount, 43)
  assert.equal(s.listCenter(owner, { view: 'upcoming' }).plans[0].id, future.id)
  assert.equal(s.listCenter(owner, { view: 'upcoming' }).history.length, 0)
  assert.equal(s.listCenter(owner, { view: 'history' }).plans[0].id, cancelled.id)
  assert.equal(s.listCenter(owner, { view: 'inbox', source: 'task' }).attentionCount, 0)
  assert.equal(s.listCenter(owner, { view: 'inbox', source: 'standalone' }).attentionCount, 43)
  assert.equal(s.listCenter(other, { view: 'inbox' }).attentionCount, 0)
  assert.equal(s.listCenter(owner, { view: 'inbox', workspace: workspaceId }).attentionCount, 0)
  assert.equal(s.listCenter(owner, { view: 'inbox', level: 'alarm' }).attentionCount, 0)
  f.reopen()
  assert.equal(f.store.listCenter(owner, { view: 'inbox' }).attentionCount, 43)
})
