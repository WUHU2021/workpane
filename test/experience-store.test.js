import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from '../src/store.js'
import { DatabaseSync } from 'node:sqlite'
import { POLICY } from '../src/experience/policy.js'
import { FORMAT, RUNTIME, CATALOG } from '../src/experience/catalog.js'
const artifact = () => ({
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  metadata: { title: 'Synthetic editor' },
  program:
    'heading = Title("Review costs", "lg")\nnote = Text("Unknown remains unknown")\nroot = Col([heading, note])',
  stateSchema: {
    version: 1,
    fields: [
      {
        id: 'rows',
        scope: 'workspace',
        type: 'array',
        nullable: false,
        meaning: 'candidate quotes',
        maxItems: 10,
        items: {
          type: 'object',
          nullable: false,
          properties: {
            id: { type: 'string', nullable: false },
            label: { type: 'string', nullable: false },
            amount: { type: 'number', nullable: true },
          },
        },
        initial: [
          { id: 'a', label: 'Alpha', amount: 100 },
          { id: 'b', label: 'Beta', amount: null },
        ],
      },
      {
        id: 'note',
        scope: 'workspace',
        type: 'string',
        nullable: false,
        meaning: 'user note',
        initial: 'default',
      },
      {
        id: 'tab',
        scope: 'personal',
        type: 'enum',
        nullable: false,
        values: ['cost', 'quality'],
        meaning: 'selected view',
        initial: 'cost',
      },
      {
        id: 'expanded',
        scope: 'view',
        type: 'boolean',
        nullable: false,
        meaning: 'ephemeral disclosure',
        initial: false,
      },
    ],
  },
  sources: [],
  assets: [],
  actions: [],
  designBrief: {
    readerGoal: 'Choose a candidate',
    consequence: 'Unknown cost can change the choice',
    firstScreen: 'Decision and next step',
  },
})
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'experience-test-'))
  const store = openStore(dir)
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const workspace = store.createWorkspace({ title: 'Synthetic' }, 'owner').id
  let seq = 0
  const run = (op, input = {}, principal = 'owner', ws = workspace) =>
    store.experience.route(ws, principal, 'experience-' + op, input)
  const mutate = (op, input, principal = 'owner', ws = workspace) =>
    store.experience.execute(ws, principal, 'experience-' + op, {
      requestId: 'r' + ++seq,
      ...input,
    })
  return { store, workspace, run, mutate, dir }
}
async function reviewed(f, d) {
  for (const c of d.challenges.filter((c) => !c.reflection)) {
    d = await f.mutate('review', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      sourceHash: d.sourceHash,
      scope: c.scope,
      reflection: 'Reviewed the concrete interaction and a simpler alternative.',
    })
  }
  return await f.mutate('review', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    sourceHash: d.sourceHash,
    scope: 'final',
    reflection: 'Verified mobile primary operation and unknown values.',
    previewEvidence: {
      sourceHash: d.sourceHash,
      viewport: 390,
      observed: 'Rendered the mobile editor and verified the primary interaction.',
    },
  })
}
async function published(f, a = artifact()) {
  let d = await f.mutate('draft', { artifact: a })
  assert.deepEqual(d.diagnostics, [])
  d = await reviewed(f, d)
  return await f.mutate('commit', { draftId: d.draftId, expectedVersion: d.draftVersion })
}
const code = (expected) => (e) => e.operationCode === expected

test('isolated content lifecycle, principal boundaries, review invalidation, idempotence and fixed revisions', async (t) => {
  const f = fixture(t)
  const a = artifact()
  a.program =
    'heading = Title("Review costs", "lg")\nnote = Text("Unknown remains unknown")\nheadingGroup = Card([heading])\nnoteGroup = Card([note])\nroot = Col([headingGroup, noteGroup])'
  let d = await f.mutate('draft', { artifact: a, requestId: 'create' })
  assert.equal((await f.mutate('draft', { artifact: a, requestId: 'create' })).draftId, d.draftId)
  assert.throws(() => f.run('read', { draftId: d.draftId }, 'other'), code('DRAFT_NOT_FOUND'))
  await assert.rejects(
    async () => await f.mutate('commit', { draftId: d.draftId, expectedVersion: 1 }),
    code('CLOSURE_REQUIRED'),
  )
  await assert.rejects(
    async () =>
      await f.mutate('patch', {
        draftId: d.draftId,
        expectedVersion: 2,
        metadata: { title: 'No' },
      }),
    code('DRAFT_CONFLICT'),
  )
  d = await reviewed(f, d)
  const unchanged = d.challenges.find((c) => c.scope === 'noteGroup').challengeId
  d = await f.mutate('patch', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    edits: [{ statementId: 'heading', source: 'heading = Title("Updated costs", "lg")' }],
  })
  assert.equal(d.final, null)
  assert.equal(d.challenges.find((c) => c.scope === 'noteGroup').challengeId, unchanged)
  assert.ok(d.challenges.find((c) => c.scope === 'noteGroup').reflection)
  assert.equal(d.challenges.find((c) => c.scope === 'headingGroup').reflection, null)
  assert.equal(d.challenges.find((c) => c.scope === 'root').reflection, null)
  d = await reviewed(f, d)
  const input = { draftId: d.draftId, expectedVersion: d.draftVersion, requestId: 'commit' }
  const p = await f.mutate('commit', input)
  assert.deepEqual(await f.mutate('commit', input), p)
  await assert.rejects(
    async () => await f.mutate('commit', { ...input, expectedVersion: 1 }),
    code('REQUEST_CONFLICT'),
  )
  const current = f.run('read', { contentId: p.contentId })
  assert.equal(current.artifact.program, d.artifact.program)
  let next = await f.mutate('draft', {
    artifact: { ...current.artifact, metadata: { title: 'Revised editor' } },
    baseRevision: { contentId: p.contentId, revisionId: p.revisionId },
  })
  next = await reviewed(f, next)
  const p2 = await f.mutate('commit', { draftId: next.draftId, expectedVersion: next.draftVersion })
  assert.equal(p2.contentId, p.contentId)
  assert.notEqual(p2.revisionId, p.revisionId)
  assert.equal(
    f.run('read', { contentId: p.contentId, revisionId: p.revisionId }).artifact.metadata.title,
    'Synthetic editor',
  )
  const other = f.store.createWorkspace({ title: 'Other' }, 'owner').id
  assert.throws(
    () => f.run('read', { contentId: p.contentId }, 'owner', other),
    code('EXPERIENCE_NOT_FOUND'),
  )
})

test('field patches retain null/empty/zero, merge disjoint stale edits and reject overlap or unstable identity', async (t) => {
  const f = fixture(t)
  const p = await published(f)
  const ref = { contentId: p.contentId, revisionId: p.revisionId, scope: 'workspace' }
  const write = async (expectedVersion, path, value) =>
    await f.mutate('state-patch', { ...ref, expectedVersion, changes: [{ path, value }] })
  let s = f.run('state-read', ref)
  assert.equal(s.values.rows[0].amount, 100)
  s = await write(0, ['rows', { recordId: 'a' }, 'amount'], null)
  assert.equal(s.values.rows[0].amount, null)
  s = await write(0, ['rows', { recordId: 'b' }, 'amount'], 0)
  assert.equal(s.version, 2)
  assert.equal(s.values.rows[0].amount, null)
  assert.equal(s.values.rows[1].amount, 0)
  await assert.rejects(
    () => write(0, ['rows', { recordId: 'a' }, 'amount'], 99),
    (e) =>
      e.operationCode === 'STATE_CONFLICT' &&
      e.expected === 2 &&
      e.conflictPaths[0][1].recordId === 'a',
  )
  s = await write(2, ['note'], '')
  assert.equal(s.values.note, '')
  await assert.rejects(
    () => write(3, ['rows', { recordId: 'b' }, 'id'], 'c'),
    code('RECORD_IDENTITY'),
  )
  await assert.rejects(() => write(3, ['rows', 0, 'amount'], 2), code('INVALID_INPUT'))
  await assert.rejects(() => write(3, ['expanded'], true), code('STATE_FIELD'))
  await assert.rejects(
    () => write(3, ['rows', { recordId: 'b' }, 'amount'], 'bad'),
    code('STATE_TYPE'),
  )
  s = await write(3, ['rows'], s.values.rows.toReversed())
  assert.equal(s.values.rows[0].id, 'b')
  s = await write(4, ['rows', { recordId: 'a' }, 'amount'], -25)
  assert.equal(s.values.rows[1].amount, -25)
  const retry = {
    ...ref,
    requestId: 'state-retry',
    expectedVersion: 5,
    changes: [{ path: ['note'], value: 'new' }],
  }
  assert.deepEqual(await f.mutate('state-patch', retry), await f.mutate('state-patch', retry))
  assert.equal(f.run('state-read', ref).values.rows[1].amount, -25)
})

test('source patch preserves saved values, schema changes cannot discard values, historical snapshots freeze and personal scope stays private', async (t) => {
  const f = fixture(t)
  const p = await published(f)
  const ref = { contentId: p.contentId, revisionId: p.revisionId, scope: 'workspace' }
  await f.mutate('state-patch', {
    ...ref,
    expectedVersion: 0,
    changes: [{ path: ['rows', { recordId: 'a' }, 'amount'], value: null }],
  })
  await f.mutate(
    'state-patch',
    {
      ...ref,
      scope: 'personal',
      expectedVersion: 0,
      changes: [{ path: ['tab'], value: 'quality' }],
    },
    'alice',
  )
  assert.equal(f.run('state-read', { ...ref, scope: 'personal' }, 'alice').values.tab, 'quality')
  assert.equal(f.run('state-read', { ...ref, scope: 'personal' }, 'bob').values.tab, 'cost')
  const a = artifact()
  a.metadata.title = 'New heading'
  a.stateSchema.fields[0].initial[0].amount = 999
  let d = await f.mutate('draft', {
    artifact: a,
    baseRevision: { contentId: p.contentId, revisionId: p.revisionId },
  })
  d = await reviewed(f, d)
  const p2 = await f.mutate('commit', { draftId: d.draftId, expectedVersion: d.draftVersion })
  const ref2 = { ...ref, revisionId: p2.revisionId }
  assert.equal(f.run('state-read', ref2).values.rows[0].amount, null)
  await f.mutate('state-patch', {
    ...ref2,
    expectedVersion: 1,
    changes: [{ path: ['rows', { recordId: 'a' }, 'amount'], value: 50 }],
  })
  assert.equal(f.run('state-read', ref).values.rows[0].amount, null)
  assert.equal(f.run('state-read', ref).historical, true)
  await assert.rejects(
    async () =>
      await f.mutate('state-patch', {
        ...ref,
        expectedVersion: 1,
        changes: [{ path: ['note'], value: 'old' }],
      }),
    code('HISTORICAL_STATE'),
  )
  const invalid = structuredClone(a)
  invalid.stateSchema.fields = invalid.stateSchema.fields.filter((f) => f.id !== 'rows')
  await assert.rejects(
    async () =>
      await f.mutate('draft', {
        artifact: invalid,
        baseRevision: { contentId: p2.contentId, revisionId: p2.revisionId },
      }),
    code('STATE_SCHEMA_CHANGE'),
  )
  const retyped = structuredClone(a)
  retyped.stateSchema.fields[0].meaning = 'different business meaning'
  await assert.rejects(
    async () =>
      await f.mutate('draft', {
        artifact: retyped,
        baseRevision: { contentId: p2.contentId, revisionId: p2.revisionId },
      }),
    code('STATE_SCHEMA_CHANGE'),
  )
})

test('invalid drafts retain diagnostics, reference authorization is checked, and failed edits are atomic', async (t) => {
  const f = fixture(t)
  const a = artifact()
  a.program = 'root = MissingComponent()'
  let d = await f.mutate('draft', { artifact: a })
  assert.ok(d.diagnostics.some((x) => x.code === 'CAPABILITY_DENIED'))
  await assert.rejects(
    async () =>
      await f.mutate('review', {
        draftId: d.draftId,
        expectedVersion: 1,
        sourceHash: d.sourceHash,
        scope: 'design',
        reflection: 'Attempting to review a broken program is rejected.',
      }),
    code('TECHNICAL_VALIDATION'),
  )
  await assert.rejects(
    async () =>
      await f.mutate('patch', {
        draftId: d.draftId,
        expectedVersion: 1,
        edits: [{ statementId: 'root', source: 'wrong = Col([])' }],
      }),
    code('STATEMENT_EDIT'),
  )
  assert.equal(f.run('read', { draftId: d.draftId }).draftVersion, 1)
  const p = await published(f)
  const other = f.store.createWorkspace({ title: 'Other workspace' }, 'owner').id
  const cross = artifact()
  cross.sources = [
    { id: 'reference', contentId: p.contentId, type: 'content', revisionId: p.revisionId },
  ]
  d = await f.mutate('draft', { artifact: cross }, 'owner', other)
  assert.ok(d.diagnostics.some((x) => x.code === 'REFERENCE_NOT_FOUND'))
  const wrongScope = { contentId: p.contentId, revisionId: p.revisionId, scope: 'workspace' }
  assert.throws(() => f.run('state-read', wrongScope, 'owner', other), code('EXPERIENCE_NOT_FOUND'))
})

test('SQLite close and reopen preserves defaults distinctions and state receipt idempotence', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'experience-reopen-'))
  let store = openStore(dir)
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const workspace = store.createWorkspace({ title: 'Reopen' }, 'owner').id
  let seq = 0
  const f = {
    mutate: (op, input) =>
      store.experience.execute(workspace, 'owner', 'experience-' + op, {
        requestId: 'reopen' + ++seq,
        ...input,
      }),
  }
  const p = await published(f)
  const input = {
    contentId: p.contentId,
    revisionId: p.revisionId,
    scope: 'workspace',
    expectedVersion: 0,
    requestId: 'saved-before-reopen',
    changes: [
      { path: ['rows', { recordId: 'a' }, 'amount'], value: null },
      { path: ['note'], value: '' },
    ],
  }
  const before = store.experience.route(workspace, 'owner', 'experience-state-patch', input)
  store.close()
  store = openStore(dir)
  assert.deepEqual(
    store.experience.route(workspace, 'owner', 'experience-state-patch', input),
    before,
  )
  const after = store.experience.route(workspace, 'owner', 'experience-state-read', {
    contentId: p.contentId,
    revisionId: p.revisionId,
    scope: 'workspace',
  })
  assert.equal(after.values.rows[0].amount, null)
  assert.equal(after.values.note, '')
  assert.equal(after.version, 1)
})

test('isolated preparations bind exact actor/input and reject racing draft versions', async (t) => {
  const f = fixture(t)
  const a = artifact()
  const draftInput = { artifact: a, requestId: 'prepared-draft' }
  assert.throws(
    () => f.store.experience.route(f.workspace, 'owner', 'experience-draft', draftInput),
    code('PREPARATION_REQUIRED'),
  )
  const token = await f.store.experience.prepare(
    f.workspace,
    'owner',
    'experience-draft',
    draftInput,
  )
  assert.throws(
    () =>
      f.store.experience.route(f.workspace, 'other', 'experience-draft', draftInput, {
        preparation: token,
      }),
    code('PREPARATION_REQUIRED'),
  )
  assert.throws(
    () =>
      f.store.experience.route(
        f.workspace,
        'owner',
        'experience-draft',
        { ...draftInput, requestId: 'tampered' },
        { preparation: token },
      ),
    code('PREPARATION_REQUIRED'),
  )
  const d = f.store.experience.route(f.workspace, 'owner', 'experience-draft', draftInput, {
    preparation: token,
  })
  assert.equal(d.validation.artifactHash, d.sourceHash)
  const patchA = {
    draftId: d.draftId,
    expectedVersion: 1,
    requestId: 'a',
    metadata: { title: 'A' },
  }
  const patchB = { ...patchA, requestId: 'b', metadata: { title: 'B' } }
  const tokenA = await f.store.experience.prepare(f.workspace, 'owner', 'experience-patch', patchA)
  const tokenB = await f.store.experience.prepare(f.workspace, 'owner', 'experience-patch', patchB)
  const updated = f.store.experience.route(f.workspace, 'owner', 'experience-patch', patchA, {
    preparation: tokenA,
  })
  assert.equal(updated.artifact.metadata.title, 'A')
  assert.throws(
    () =>
      f.store.experience.route(f.workspace, 'owner', 'experience-patch', patchB, {
        preparation: tokenB,
      }),
    code('DRAFT_CONFLICT'),
  )
  assert.equal(f.run('read', { draftId: d.draftId }).artifact.metadata.title, 'A')
})

test('worker-composed invalid drafts remain reviewable as diagnostics without main-thread parsing', async (t) => {
  const f = fixture(t)
  const a = artifact()
  a.program = 'root = MissingComponent()'
  let d = await f.mutate('draft', { artifact: a })
  assert.ok(d.validation.diagnostics.length)
  d = await f.mutate('patch', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    metadata: { title: 'Still invalid' },
  })
  assert.ok(d.diagnostics.some((x) => x.code === 'CAPABILITY_DENIED'))
  await assert.rejects(
    f.mutate('review', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      scope: 'design',
      sourceHash: d.sourceHash,
      reflection: 'Cannot approve invalid source.',
    }),
    code('TECHNICAL_VALIDATION'),
  )
})
test('revocation during async preparation prevents any write', async (t) => {
  const f = fixture(t)
  const input = { artifact: artifact(), requestId: 'revoked' }
  await assert.rejects(
    f.store.experience.execute(f.workspace, 'owner', 'experience-draft', input, {
      revalidate() {
        throw Object.assign(new Error('Revoked'), { code: 'REVOKED' })
      },
    }),
    (e) => e.code === 'REVOKED',
  )
  // No receipt was written: the same request can execute after renewed authority.
  const d = await f.store.experience.execute(f.workspace, 'owner', 'experience-draft', input, {
    revalidate() {},
  })
  assert.equal(d.draftVersion, 1)
})

test('source patches reject saved array bound violations, allow expansion and preserve saved values atomically', async (t) => {
  const f = fixture(t)
  const p = await published(f)
  const ref = { contentId: p.contentId, revisionId: p.revisionId, scope: 'workspace' }
  const saved = [
    { id: 'a', label: 'Alpha', amount: 100 },
    { id: 'b', label: 'Beta', amount: null },
    { id: 'c', label: 'Gamma', amount: 0 },
  ]
  await f.mutate('state-patch', {
    ...ref,
    expectedVersion: 0,
    changes: [{ path: ['rows'], value: saved }],
  })
  let d = await f.mutate('draft', {
    artifact: artifact(),
    baseRevision: { contentId: p.contentId, revisionId: p.revisionId },
  })
  const smaller = structuredClone(d.artifact.stateSchema)
  smaller.fields[0].maxItems = 2
  await assert.rejects(
    f.mutate('patch', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      stateSchema: smaller,
    }),
    (e) => e.operationCode === 'STATE_SCHEMA_CHANGE' && e.path[1] === 'rows',
  )
  assert.equal(f.run('read', { draftId: d.draftId }).draftVersion, d.draftVersion)
  assert.deepEqual(f.run('state-read', ref).values.rows, saved)
  const larger = structuredClone(d.artifact.stateSchema)
  larger.fields[0].maxItems = 20
  d = await f.mutate('patch', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    stateSchema: larger,
  })
  d = await reviewed(f, d)
  const next = await f.mutate('commit', { draftId: d.draftId, expectedVersion: d.draftVersion })
  assert.deepEqual(f.run('state-read', { ...ref, revisionId: next.revisionId }).values.rows, saved)
})

test('page budgets compose shared state with each personal state without mixing private readers', async (t) => {
  const f = fixture(t)
  const a = artifact()
  const bulk = (id, scope) => ({
    id,
    scope,
    type: 'array',
    nullable: false,
    meaning: id,
    initial: [],
    maxItems: 20,
    items: { type: 'string', nullable: false },
  })
  a.stateSchema.fields.push(bulk('sharedBulk', 'workspace'), bulk('personalBulk', 'personal'))
  const p = await published(f, a)
  const ref = { contentId: p.contentId, revisionId: p.revisionId }
  const payload = (count) => Array(count).fill('x'.repeat(10000))
  await f.mutate('state-patch', {
    ...ref,
    scope: 'workspace',
    expectedVersion: 0,
    changes: [{ path: ['sharedBulk'], value: payload(14) }],
  })
  for (const owner of ['alice', 'bob']) {
    await f.mutate(
      'state-patch',
      {
        ...ref,
        scope: 'personal',
        expectedVersion: 0,
        changes: [{ path: ['personalBulk'], value: payload(10) }],
      },
      owner,
    )
  }
  // Each personal blob is legal alone; a larger one fails only after composition.
  await assert.rejects(
    f.mutate(
      'state-patch',
      {
        ...ref,
        scope: 'personal',
        expectedVersion: 1,
        changes: [{ path: ['personalBulk'], value: payload(14) }],
      },
      'alice',
    ),
    code('STATE_RUNTIME'),
  )
  assert.equal(
    f.run('state-read', { ...ref, scope: 'personal' }, 'alice').values.personalBulk.length,
    10,
  )
  // A shared change must preserve renderability for every saved personal scope.
  await assert.rejects(
    f.mutate('state-patch', {
      ...ref,
      scope: 'workspace',
      expectedVersion: 1,
      changes: [{ path: ['sharedBulk'], value: payload(17) }],
    }),
    code('STATE_RUNTIME'),
  )
  assert.equal(f.run('state-read', { ...ref, scope: 'workspace' }).values.sharedBulk.length, 14)
  // Source defaults alone fit the budget, but defaults + retained values do not.
  const d = await f.mutate('draft', {
    artifact: a,
    baseRevision: { contentId: p.contentId, revisionId: p.revisionId },
  })
  const narrower = structuredClone(a.stateSchema)
  narrower.fields.find((field) => field.id === 'personalBulk').maxItems = 9
  await assert.rejects(
    f.mutate('patch', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      stateSchema: narrower,
    }),
    code('STATE_SCHEMA_CHANGE'),
  )
  const changed = structuredClone(a.stateSchema)
  changed.fields.push({ ...bulk('viewBulk', 'view'), initial: payload(4) })
  await assert.rejects(
    f.mutate('patch', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      stateSchema: changed,
    }),
    code('STATE_RUNTIME'),
  )
  assert.equal(f.run('read', { draftId: d.draftId }).draftVersion, d.draftVersion)
  assert.equal(
    f.run('state-read', { ...ref, scope: 'personal' }, 'bob').values.personalBulk.length,
    10,
  )
})
test('prepared source patches recheck saved values changed while the worker was running', async (t) => {
  const f = fixture(t)
  const p = await published(f)
  const ref = { contentId: p.contentId, revisionId: p.revisionId, scope: 'workspace' }
  const d = await f.mutate('draft', {
    artifact: artifact(),
    baseRevision: { contentId: p.contentId, revisionId: p.revisionId },
  })
  const schema = structuredClone(d.artifact.stateSchema)
  schema.fields[0].maxItems = 2
  const patch = {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    stateSchema: schema,
    requestId: 'prepared-narrowing',
  }
  const preparation = await f.store.experience.prepare(
    f.workspace,
    'owner',
    'experience-patch',
    patch,
  )
  await f.mutate('state-patch', {
    ...ref,
    expectedVersion: 0,
    changes: [
      {
        path: ['rows'],
        value: [
          ...artifact().stateSchema.fields[0].initial,
          { id: 'c', label: 'New quote', amount: 0 },
        ],
      },
    ],
  })
  assert.throws(
    () =>
      f.store.experience.route(f.workspace, 'owner', 'experience-patch', patch, { preparation }),
    code('STATE_SCHEMA_CHANGE'),
  )
  assert.equal(f.run('read', { draftId: d.draftId }).draftVersion, d.draftVersion)
  assert.equal(f.run('state-read', ref).values.rows.length, 3)
})

test('scoped review batches are atomic, idempotent and never bypass final closure', async (t) => {
  const f = fixture(t)
  const d = await f.mutate('draft', { artifact: artifact() })
  const base = { draftId: d.draftId, expectedVersion: d.draftVersion, sourceHash: d.sourceHash }
  const reviews = d.challenges.map((c) => ({
    scope: c.scope,
    reflection: 'Concrete test reflection contrasts this scope with a simpler alternative.',
  }))
  await assert.rejects(
    f.mutate('review', {
      ...base,
      reviews: [
        reviews[0],
        {
          scope: 'unknown-scope',
          reflection: 'This scope does not exist and must roll back the batch.',
        },
      ],
    }),
    code('REVIEW_SCOPE'),
  )
  assert.equal(f.run('read', { draftId: d.draftId }).challenges[0].reflection, null)
  await assert.rejects(
    f.mutate('review', { ...base, reviews: [reviews[0], reviews[0]] }),
    code('REVIEW_BATCH'),
  )
  await assert.rejects(
    f.mutate('review', {
      ...base,
      reviews: [
        { scope: 'final', reflection: 'A final review must not pass through the scoped batch.' },
      ],
    }),
    code('REVIEW_BATCH'),
  )
  const command = { ...base, reviews, requestId: 'batch-once' }
  const r = await f.mutate('review', command)
  assert.equal(r.draftVersion, d.draftVersion + 1)
  assert.ok(r.challenges.every((c) => c.reflection))
  assert.equal(r.final, null)
  assert.deepEqual(await f.mutate('review', command), r)
  await assert.rejects(
    f.mutate('commit', { draftId: r.draftId, expectedVersion: r.draftVersion }),
    code('CLOSURE_REQUIRED'),
  )
})

test('an unreviewed visual group blocks final closure even when its parent was reviewed', async (t) => {
  const f = fixture(t)
  const a = artifact()
  a.program = 'quote = Card([Text("Confirm the quoted amount")])\nroot = Col([quote])'
  let d = await f.mutate('draft', { artifact: a })
  d = await f.mutate('review', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    sourceHash: d.sourceHash,
    reviews: d.challenges
      .filter((c) => c.scope !== 'quote')
      .map((c) => ({
        scope: c.scope,
        reflection: 'Checked the whole-page reading order and the current decision.',
      })),
  })
  assert.deepEqual(
    d.challenges.filter((c) => !c.reflection).map((c) => c.scope),
    ['quote'],
  )
  await assert.rejects(
    f.mutate('review', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      sourceHash: d.sourceHash,
      scope: 'final',
      reflection: 'The parent was checked but this must not approve the unreviewed child.',
      previewEvidence: {
        sourceHash: d.sourceHash,
        viewport: 390,
        observed: 'Synthetic protocol evidence; no visual quality claim.',
      },
    }),
    code('CLOSURE_REQUIRED'),
  )
  await assert.rejects(
    f.mutate('commit', { draftId: d.draftId, expectedVersion: d.draftVersion }),
    code('CLOSURE_REQUIRED'),
  )
})

test('old open policy rejects review and commit until explicit patch revalidates every scope', async (t) => {
  const f = fixture(t)
  const a = artifact()
  a.program = 'label = Text("Confirm the quote")\nquote = Card([label])\nroot = Col([quote])'
  let d = await reviewed(f, await f.mutate('draft', { artifact: a }))
  const db = new DatabaseSync(join(f.dir, 'workpane.sqlite'))
  try {
    // Simulate a stored older policy while retaining even matching fingerprints:
    // the explicit version change must never trust previous attestations.
    const old = { ...d, policyVersion: 'workpane.experience-policy/4' }
    const serialized = JSON.stringify(old)
    db.prepare('UPDATE experience_draft SET state=? WHERE id=?').run(serialized, d.draftId)
    const changed = (error) =>
      error.status === 409 &&
      error.operationCode === 'POLICY_CHANGED' &&
      error.expected === POLICY &&
      /experience-patch/.test(error.operationRemedy)
    assert.equal(
      f.run('read', { draftId: d.draftId }).policyVersion,
      'workpane.experience-policy/4',
    )
    await assert.rejects(
      f.mutate('review', {
        draftId: d.draftId,
        expectedVersion: d.draftVersion,
        sourceHash: d.sourceHash,
        scope: 'design',
        reflection: 'Previously reviewed design cannot be accepted under a new policy.',
      }),
      changed,
    )
    await assert.rejects(
      f.mutate('commit', { draftId: d.draftId, expectedVersion: d.draftVersion }),
      changed,
    )
    assert.equal(
      db.prepare('SELECT state FROM experience_draft WHERE id=?').get(d.draftId).state,
      serialized,
    )
    const beforeIds = new Set(d.challenges.map((c) => c.challengeId))
    const beforeVersion = d.draftVersion
    d = await f.mutate('patch', { draftId: d.draftId, expectedVersion: d.draftVersion })
    assert.equal(d.policyVersion, POLICY)
    assert.equal(d.draftVersion, beforeVersion + 1)
    assert.equal(d.sourceHash, old.sourceHash)
    assert.deepEqual(d.diagnostics, [])
    assert.deepEqual(
      d.challenges.map((c) => c.scope),
      ['design', 'quote', 'root'],
    )
    assert.ok(d.challenges.every((c) => c.reflection === null && !beforeIds.has(c.challengeId)))
    assert.equal(d.final, null)
    await assert.rejects(
      f.mutate('commit', { draftId: d.draftId, expectedVersion: d.draftVersion }),
      code('CLOSURE_REQUIRED'),
    )
    d = await reviewed(f, d)
    assert.equal(
      (await f.mutate('commit', { draftId: d.draftId, expectedVersion: d.draftVersion })).status,
      'published',
    )
    const abandoned = await f.mutate('draft', { artifact: a })
    db.prepare('UPDATE experience_draft SET state=? WHERE id=?').run(
      JSON.stringify({ ...abandoned, policyVersion: 'workpane.experience-policy/4' }),
      abandoned.draftId,
    )
    assert.equal(
      (
        await f.mutate('abort', {
          draftId: abandoned.draftId,
          expectedVersion: abandoned.draftVersion,
        })
      ).status,
      'aborted',
    )
  } finally {
    db.close()
  }
})
