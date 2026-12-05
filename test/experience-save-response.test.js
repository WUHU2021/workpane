import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeSaveResponse } from '../web/experience-save-response.js'

test('a state receipt adopts server values only for unchanged fields in its scope', () => {
  const saved = {
    amount: 80,
    zero: null,
    preference: 'personal',
    details: { note: 'before' },
    rows: [{ id: 'a', amount: 4 }],
  }
  const submitted = { ...saved, amount: 100, details: { note: 'submitted' } }
  const draft = { ...submitted, amount: 120, zero: 0, details: { note: 'submitted' } }
  const returned = {
    amount: 100,
    zero: null,
    details: { note: 'confirmed' },
    rows: [{ id: 'a', amount: 5 }],
  }
  assert.deepEqual(mergeSaveResponse({ saved, submitted, draft, returned }), {
    saved: { ...returned, preference: 'personal' },
    draft: { ...returned, amount: 120, zero: 0, preference: 'personal' },
  })
  assert.equal(draft.details.note, 'submitted')
  assert.equal(saved.amount, 80)
  assert.equal(returned.amount, 100)
})
