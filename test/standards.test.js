import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { standardsService } from '../src/standards.js'

test('Standards indexes and pages are derived from one versioned source', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'workpane-standards-'))
  const source = join(directory, 'source.md')
  const text =
    '# Standards\n\n<!-- topic: overview -->\n## Overview\n\nBootstrap.\n\n<!-- topic: context -->\n## Context\n\nA😀B\n'
  try {
    await writeFile(source, text)
    let get = standardsService(join(directory, 'snapshots'), source)
    const first = get({})
    assert.deepEqual(first.topics, ['overview', 'context'])
    assert.equal(first.changedTopics, null)
    assert.equal(get({ knownVersion: first.revision }).unchanged, true)
    assert.equal(get({ knownVersion: first.revision }).guide, undefined)
    let body = ''
    let offset = 0
    while (offset !== null) {
      const part = get({ topic: 'context', revision: first.revision, offset, limit: 1 })
      body += part.guide
      offset = part.nextOffset
    }
    assert.equal(body, 'A😀B')
    await writeFile(source, text.replace('A😀B', 'New facts.'))
    get = standardsService(join(directory, 'snapshots'), source)
    const second = get({ knownVersion: first.revision })
    assert.notEqual(second.standardsVersion, first.standardsVersion)
    assert.equal(second.version, first.version)
    assert.deepEqual(second.changedTopics, ['context'])
    assert.equal(get({ revision: first.revision, topic: 'context' }).guide, 'A😀B')
    assert.equal(get({ topic: 'context' }).guide, 'New facts.')
    assert.throws(() => get({ revision: '0'.repeat(64) }), /revision not found/)
    assert.throws(() => get({ topic: 'missing' }), /topic not found/)
  } finally {
    await rm(directory, { recursive: true })
  }
})
