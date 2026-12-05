import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canCompleteTask } from '../web/experience-task.js'

test('a TaskRef can complete only an active task with a valid expected version', () => {
  for (const state of ['open', 'in_progress', 'waiting_user', 'waiting_external', 'deferred']) {
    assert.equal(canCompleteTask({ state, version: 1 }), true, state)
  }
  for (const state of ['completed', 'cancelled', 'unknown']) {
    assert.equal(canCompleteTask({ state, version: 1 }), false, state)
  }
  for (const version of [undefined, 0, -1, 1.5, NaN, '1']) {
    assert.equal(canCompleteTask({ state: 'open', version }), false, String(version))
  }
  assert.equal(canCompleteTask(null), false)
  assert.equal(canCompleteTask(undefined), false)
})
