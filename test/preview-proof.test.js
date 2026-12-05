import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { previewProof } from '../src/experience/preview-proof.js'
import { Problem } from '../src/store.js'

test('a capture gates only the same draft, principal, workspace, build and freshness window', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'workpane-proof-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const current = previewProof(root, Problem, 'build-v1')
  const otherBuild = previewProof(root, Problem, 'build-v2')
  t.after(() => {
    current.close()
    otherBuild.close()
  })
  current.record('workspace', 'author', 'draft-1', { sourceHash: 'test-hash', build: 'build-v1' })
  current.require('workspace', 'author', 'draft-1', 'test-hash')
  for (const arguments_ of [
    ['workspace', 'author', 'draft-2', 'test-hash'],
    ['workspace', 'other-author', 'draft-1', 'test-hash'],
    ['other-workspace', 'author', 'draft-1', 'test-hash'],
    ['workspace', 'author', 'draft-1', 'different-hash'],
  ]) {
    assert.throws(() => current.require(...arguments_), { operationCode: 'PREVIEW_REQUIRED' })
  }
  assert.throws(() => otherBuild.require('workspace', 'author', 'draft-1', 'test-hash'), {
    operationCode: 'PREVIEW_REQUIRED',
  })
  const db = new DatabaseSync(join(root, 'experience-preview-proof.sqlite'))
  try {
    db.prepare('UPDATE proof SET at = ?').run(Date.now() - 8 * 86_400_000)
  } finally {
    db.close()
  }
  assert.throws(() => current.require('workspace', 'author', 'draft-1', 'test-hash'), {
    operationCode: 'PREVIEW_REQUIRED',
  })
})
