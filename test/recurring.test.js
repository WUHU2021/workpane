import assert from 'node:assert/strict'
import { randomUUID, createECDH, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { nextOccurrence } from '../src/tasks/recurrence.js'
import { openTaskStore } from '../src/tasks/store.js'

const epoch = Date.parse
function occurrence(local, frequency, rule, after, zone = 'America/Los_Angeles', fold) {
  const value = nextOccurrence(
    { when: { local, zone, fold }, recurrence: { frequency, ...rule } },
    epoch(after),
  )
  return value === null ? null : new Date(value).toISOString()
}
test('calendar repeats handle DST, elapsed hours, weekdays, short months and inclusive end dates', () => {
  assert.equal(
    occurrence('2027-03-13T02:30', 'daily', {}, '2027-03-13T11:00Z'),
    '2027-03-15T09:30:00.000Z',
  )
  assert.equal(
    occurrence('2027-11-06T01:30', 'daily', {}, '2027-11-06T09:00Z'),
    '2027-11-07T08:30:00.000Z',
  )
  assert.equal(
    occurrence(
      '2027-11-06T01:30',
      'daily',
      {},
      '2027-11-06T09:00Z',
      'America/Los_Angeles',
      'later',
    ),
    '2027-11-07T09:30:00.000Z',
  )
  assert.equal(
    occurrence('2027-03-13T09:00', 'daily', {}, '2027-03-13T17:00Z'),
    '2027-03-14T16:00:00.000Z',
  )
  assert.equal(
    occurrence('2027-03-13T09:00', 'interval', { amount: 24, unit: 'hours' }, '2027-03-13T17:00Z'),
    '2027-03-14T17:00:00.000Z',
  )
  assert.equal(
    occurrence('2027-01-02T09:00', 'weekly', { weekdays: [1, 4] }, '2027-01-02T17:00Z'),
    '2027-01-04T17:00:00.000Z',
  )
  assert.equal(
    occurrence('2027-01-31T09:00', 'monthly', { day: 31 }, '2027-01-31T17:00Z'),
    '2027-03-31T16:00:00.000Z',
  )
  assert.equal(
    occurrence('2027-01-01T09:00', 'daily', { until: '2027-01-02' }, '2027-01-01T17:00Z'),
    '2027-01-02T17:00:00.000Z',
  )
  assert.equal(
    occurrence('2027-01-01T09:00', 'daily', { until: '2027-01-02' }, '2027-01-02T17:00Z'),
    null,
  )
})

test('recurring generations survive restart, fan out once and advance without old bursts', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'workpane-recurring-'))
  let now = epoch('2027-01-01T16:59:00Z')
  const owner = { id: 'fixture', verified: false }
  const space = randomUUID()
  const config = {
    workspace: () => ({ status: 'active' }),
    validateReference: () => {},
    now: () => now,
  }
  let store = openTaskStore(directory, config)
  t.after(() => {
    store.close()
    rmSync(directory, { recursive: true, force: true })
  })
  function device() {
    const keys = createECDH('prime256v1')
    keys.generateKeys()
    return {
      endpoint: 'https://web.push.apple.com/' + randomUUID(),
      keys: {
        p256dh: keys.getPublicKey().toString('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    }
  }
  store.register(owner, device())
  store.register(owner, device())
  const task = store.writeTask(
    owner,
    { title: 'Recurring fixture', workspaceId: space, requestId: randomUUID() },
    'create',
  )
  const request = {
    taskId: task.id,
    requestId: randomUUID(),
    schedule: {
      title: 'Recurring delivery',
      level: 'alarm',
      when: { local: '2027-01-01T09:00', zone: 'America/Los_Angeles' },
      recurrence: { frequency: 'interval', amount: 1, unit: 'minutes' },
    },
  }
  const first = store.writeReminder(owner, request)
  assert.deepEqual(store.writeReminder(owner, request), first)
  assert.equal(store.reminderDetails(owner, first.id).workspaceId, space)
  now = first.nextOccurrence.scheduledAt
  const peer = openTaskStore(directory, config)
  try {
    assert.equal(store.materialize(true), 1)
    assert.equal(peer.materialize(true), 0)
  } finally {
    peer.close()
  }
  const a = store.claim()
  const b = store.claim()
  assert.notEqual(a.deviceId, b.deviceId)
  assert.equal(a.noticeId, b.noticeId)
  assert.equal(store.claim(), null)
  store.settle(a, { state: 'accepted', status: 201 })
  store.close()
  now += 31000
  store = openTaskStore(directory, config)
  store.materialize(true)
  const delivered = store.listCenter(owner, {}).history[0]
  assert.deepEqual(delivered.attempts.map((row) => row.state).sort(), ['accepted', 'uncertain'])
  assert.equal(store.claim(), null)
  const action = (action, version) =>
    store.writeReminder(owner, {
      id: first.id,
      expectedVersion: version,
      action,
      requestId: randomUUID(),
    })
  const skipped = action('skip', first.version)
  assert.equal(skipped.nextOccurrence.scheduledAt, first.nextOccurrence.scheduledAt + 120000)
  assert.throws(() => action('skip', first.version), /更新/)
  const paused = action('pause', skipped.version)
  assert.equal(paused.nextOccurrence, null)
  now += 20 * 60000
  assert.equal(store.materialize(true), 0)
  const resumed = action('resume', paused.version)
  assert.ok(resumed.nextOccurrence.scheduledAt > now)
  now = resumed.nextOccurrence.scheduledAt + 20 * 60000
  assert.equal(store.materialize(true), 0)
  assert.ok(store.reminderDetails(owner, first.id).nextOccurrence.scheduledAt > now)
  assert.equal(store.listCenter(owner, {}).history.length, 1)
  const cancelledTask = store.writeTask(
    owner,
    { id: task.id, expectedVersion: task.version, state: 'cancelled', requestId: randomUUID() },
    'update',
  )
  assert.equal(store.reminderDetails(owner, first.id).state, 'cancelled')
  now += 3600000
  assert.equal(store.materialize(true), 0)
  store.writeTask(
    owner,
    { id: task.id, expectedVersion: cancelledTask.version, state: 'open', requestId: randomUUID() },
    'update',
  )
  assert.equal(store.reminderDetails(owner, first.id).nextOccurrence, null)
  t.diagnostic(
    JSON.stringify({
      task: task.id,
      reminder: first.id,
      first: first.nextOccurrence,
      next: resumed.nextOccurrence,
      delivery: ['accepted', 'uncertain'],
      cancelled: 'cancelled',
    }),
  )
})
