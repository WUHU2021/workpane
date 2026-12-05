import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveTaskLifecycle } from '../src/tasks/lifecycle.js'

test('completion stamps the first write, keeps the old stamp, and clears it on reopening', () => {
  const candidate = { state: 'completed', deferred: null }
  const first = resolveTaskLifecycle(candidate, {
    previous: null,
    updatesDeferred: false,
    now: 100,
  })
  assert.equal(first.completedAt, 100)
  const previous = { state: 'completed', completedAt: first.completedAt }
  const later = { previous, updatesDeferred: false, now: 120 }
  assert.equal(resolveTaskLifecycle(candidate, later).completedAt, 100)
  assert.equal(resolveTaskLifecycle({ ...candidate, state: 'open' }, later).completedAt, null)
})

test('historical postponements remain intact and updated ones require validation', () => {
  const deferred = { local: '2030-01-02T09:30', zone: 'UTC' }
  const candidate = { state: 'deferred', deferred }
  const prior = { previous: { state: 'deferred', completedAt: null }, now: 100 }
  assert.deepEqual(resolveTaskLifecycle(candidate, { ...prior, updatesDeferred: false }), {
    deferred,
    stateForValidation: 'open',
    completedAt: null,
  })
  const updated = { ...prior, updatesDeferred: true }
  assert.equal(resolveTaskLifecycle(candidate, updated).stateForValidation, 'deferred')
  assert.equal(resolveTaskLifecycle({ ...candidate, state: 'open' }, updated).deferred, null)
})
