import test from 'node:test'
import assert from 'node:assert/strict'
import { presentationWrapperSchemas as schemas } from '../src/experience/presentation-catalog.js'
test('presentation contracts retain unknown progress and reject invalid dates/duplicate identities', () => {
  assert.equal(schemas.Progress.parse({ value: null, max: 8, label: 'unknown' }).value, null)
  assert.equal(schemas.Progress.safeParse({ value: 0, max: 0, label: 'invalid' }).success, false)
  assert.equal(schemas.DateStamp.safeParse({ date: '2024-02-29' }).success, true)
  for (const date of ['2026-02-29', '2026-04-31', '2026-12-04T00:00:00Z']) {
    assert.equal(schemas.DateStamp.safeParse({ date }).success, false)
  }
  assert.equal(
    schemas.StatusSteps.safeParse({
      items: [
        { id: 'a', label: 'A', status: 'current' },
        { id: 'a', label: 'B', status: 'pending' },
      ],
    }).success,
    false,
  )
  const playback = { value: 0, min: 0, max: 10, step: 1, label: 'position' }
  assert.equal(schemas.Playback.parse(playback).intervalMs, 500)
  for (const invalid of [{ intervalMs: 199 }, { step: 0 }, { max: Infinity }, { value: NaN }]) {
    assert.equal(schemas.Playback.safeParse({ ...playback, ...invalid }).success, false)
  }
})
