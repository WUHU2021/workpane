import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { experienceServer } from './helpers/experience-server.js'
import { experienceSchemas } from '../src/experience/contracts.js'
import { feeEditor } from '../docs/examples/experience-fixtures.js'

async function closeReview(f, d) {
  const capture = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: {
      target: { kind: 'draft', draftId: d.draftId, draftVersion: d.draftVersion },
      width: 390,
      height: 844,
      theme: 'light',
      actions: [],
    },
  })
  assert.equal(capture.sourceHash, d.sourceHash)
  assert.ok(capture.captures[0].targets.length)
  for (const challenge of d.challenges.filter((c) => !c.reflection)) {
    d = await f.mutate('experience-review', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      sourceHash: d.sourceHash,
      scope: challenge.scope,
      reflection: 'HTTP synthetic test reviews unknown values and a simpler arrangement.',
    })
  }
  return f.mutate('experience-review', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    sourceHash: d.sourceHash,
    scope: 'final',
    reflection: 'Captured the real 390px renderer and checked target presence and overflow.',
    previewEvidence: {
      sourceHash: d.sourceHash,
      viewport: 390,
      observed:
        'Actual 390px JPEG captured; declared interactive targets were present. Automatic protocol check, no human visual judgment claimed.',
    },
  })
}

test('actual isolated HTTP Experience lifecycle, persistent state, host task actions and authorization', async (t) => {
  const f = await experienceServer(t, { capture: true })
  const artifact = structuredClone(feeEditor)
  artifact.metadata.title = 'HTTP synthetic fees'
  artifact.actions = [{ id: 'complete-check', type: 'task.complete', taskId: f.task.id }]
  artifact.sources = [{ id: 'check-source', type: 'task', taskId: f.task.id, version: 1 }]
  const start = await f.run('design-start', {
    intent: 'Edit synthetic fees and complete a synthetic check',
  })
  assert.equal(start.format, 'workpane.experience/1')
  assert.ok(start.workflow.includes('experience-commit'))
  const catalog = await f.run('experience-catalog', { component: 'KeyedRows' })
  assert.equal(catalog.component, 'KeyedRows')
  const unknown = await f.request('/api/experience/experience-catalog', {
    workspaceId: f.workspace.id,
    input: { component: 'MissingSyntheticWidget' },
  })
  assert.equal(unknown.status, 404)
  assert.equal(unknown.body.code, 'COMPONENT_NOT_FOUND')
  assert.equal(unknown.body.retryable, false)
  const discovery = await f.ok('/api/v1/workspace/operation-index', {
    workspaceId: f.workspace.id,
    domain: 'experience',
  })
  assert.ok(discovery.operations.some((row) => row.typedFacade === 'workpane_capture_preview'))
  const scopedIndex = await f.request(
    '/api/v1/workspace/operation-index',
    { workspaceId: f.workspace.id, domain: 'experience' },
    f.scoped,
  )
  assert.deepEqual(scopedIndex.body.operations, [])
  let d = await f.mutate('experience-draft', { artifact })
  assert.deepEqual(d.diagnostics, [])
  assert.equal((await f.run('experience-read', { draftId: d.draftId })).sourceHash, d.sourceHash)
  const early = await f.request('/api/experience/experience-commit', {
    workspaceId: f.workspace.id,
    input: { draftId: d.draftId, expectedVersion: 1, requestId: 'early' },
  })
  assert.equal(early.status, 409)
  assert.equal(early.body.code, 'CLOSURE_REQUIRED')
  d = await f.mutate('experience-patch', {
    draftId: d.draftId,
    expectedVersion: 1,
    metadata: { title: 'Patched HTTP fees' },
  })
  assert.deepEqual(d.artifact.actions, artifact.actions)
  assert.deepEqual(d.artifact.sources, artifact.sources)
  d = await closeReview(f, d)
  const commit = { draftId: d.draftId, expectedVersion: d.draftVersion, requestId: 'publish-once' }
  const p = await f.mutate('experience-commit', commit)
  assert.deepEqual(await f.mutate('experience-commit', commit), p)
  const read = await f.run('experience-read', { contentId: p.contentId, revisionId: p.revisionId })
  assert.equal(read.artifact.metadata.title, 'Patched HTTP fees')
  const ref = { workspaceId: f.workspace.id, contentId: p.contentId, revisionId: p.revisionId }
  let state = await f.ok('/api/experience/state-read', { ...ref, scope: 'workspace' })
  assert.equal(state.values.fees[2].amount, null)
  state = await f.ok('/api/experience/state-patch', {
    ...ref,
    scope: 'workspace',
    expectedVersion: 0,
    requestId: 'set-air',
    changes: [{ path: ['fees', { recordId: 'air' }, 'amount'], value: null }],
  })
  assert.equal(state.values.fees[0].amount, null)
  state = await f.ok('/api/experience/state-patch', {
    ...ref,
    scope: 'workspace',
    expectedVersion: 0,
    requestId: 'set-hotel',
    changes: [{ path: ['fees', { recordId: 'hotel' }, 'amount'], value: 0 }],
  })
  assert.equal(state.values.fees[1].amount, 0)
  const conflict = await f.request('/api/experience/state-patch', {
    ...ref,
    scope: 'workspace',
    expectedVersion: 0,
    requestId: 'conflict',
    changes: [{ path: ['fees', { recordId: 'air' }, 'amount'], value: 200 }],
  })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.code, 'STATE_CONFLICT')
  assert.equal(conflict.body.expected, 2)
  assert.equal(conflict.body.received, 0)
  assert.equal(conflict.body.retryable, false)
  assert.deepEqual(conflict.body.conflictPaths, [['fees', { recordId: 'air' }, 'amount']])
  const retry = await f.ok('/api/experience/state-patch', {
    ...ref,
    scope: 'workspace',
    expectedVersion: 2,
    requestId: 'resolve-conflict',
    changes: [{ path: ['fees', { recordId: 'air' }, 'amount'], value: 200 }],
  })
  assert.equal(retry.values.fees[0].amount, 200)
  await f.ok('/api/experience/state-patch', {
    ...ref,
    scope: 'personal',
    expectedVersion: 0,
    requestId: 'tab',
    changes: [{ path: ['view'], value: 'summary' }],
  })
  assert.equal(
    (await f.ok('/api/experience/state-read', { ...ref, scope: 'personal' })).values.view,
    'summary',
  )
  const context = await f.ok('/api/experience/context', ref)
  assert.equal(context.tasks[f.task.id].state, 'open')
  const action = {
    ...ref,
    actionId: 'complete-check',
    expectedVersion: context.tasks[f.task.id].version,
    requestId: randomUUID(),
  }
  const changed = await f.ok('/api/experience/action', action)
  assert.equal(changed.task.state, 'completed')
  assert.deepEqual(await f.ok('/api/experience/action', action), changed)
  assert.equal((await f.ok('/api/experience/context', ref)).tasks[f.task.id].state, 'completed')
  assert.equal(
    (
      await f.request('/api/experience/action', {
        ...action,
        actionId: 'undeclared',
        requestId: randomUUID(),
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await f.request('/api/experience/experience-read', {
        workspaceId: f.foreign.id,
        input: { contentId: p.contentId },
      })
    ).status,
    404,
  )
  assert.equal(
    (
      await f.request('/api/experience/state-read', {
        ...ref,
        workspaceId: f.foreign.id,
        scope: 'workspace',
      })
    ).status,
    404,
  )
  assert.equal(
    (
      await f.request(
        '/api/experience/experience-read',
        { workspaceId: f.workspace.id, input: { contentId: p.contentId } },
        null,
      )
    ).status,
    403,
  )
  const scopedDraft = await f.request(
    '/api/v1/workspace/experience-read',
    { workspaceId: f.workspace.id, input: { draftId: d.draftId } },
    f.scoped,
  )
  assert.equal(scopedDraft.status, 404)
  const personal = await f.request(
    '/api/v1/workspace/experience-state-read',
    {
      workspaceId: f.workspace.id,
      input: { contentId: p.contentId, revisionId: p.revisionId, scope: 'personal' },
    },
    f.scoped,
  )
  assert.equal(personal.status, 404)
  const scopedRead = await f.request(
    '/api/v1/workspace/experience-read',
    { workspaceId: f.workspace.id, input: { contentId: p.contentId } },
    f.scoped,
  )
  assert.equal(scopedRead.status, 404)
})

test('actual isolated HTTP capture returns real image bytes without changing persisted state', async (t) => {
  const f = await experienceServer(t, { capture: true })
  const d = await f.mutate('experience-draft', { artifact: feeEditor })
  const result = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: {
      target: { kind: 'draft', draftId: d.draftId, draftVersion: d.draftVersion },
      width: 390,
      height: 844,
      theme: 'light',
      actions: [],
    },
  })
  assert.equal(result.sourceHash, d.sourceHash)
  assert.equal(result.captures.length, 1)
  assert.equal(result.captures[0].mimeType, 'image/jpeg')
  assert.ok(Buffer.from(result.captures[0].data, 'base64').length > 1000)
  assert.equal(result.captures[0].horizontalOverflow, false)
  assert.equal(
    (await f.run('experience-read', { draftId: d.draftId })).draftVersion,
    d.draftVersion,
  )
})

test('metadata patch contract preserves omitted resource declarations and accepts explicit clearing', () => {
  const base = {
    draftId: randomUUID(),
    expectedVersion: 1,
    requestId: 'schema-check',
    metadata: { title: 'A new title' },
  }
  const parsed = experienceSchemas['experience-patch'].parse(base)
  for (const key of ['sources', 'assets', 'actions']) {
    assert.equal(Object.hasOwn(parsed, key), false)
  }
  const cleared = experienceSchemas['experience-patch'].parse({
    ...base,
    sources: [],
    assets: [],
    actions: [],
  })
  for (const key of ['sources', 'assets', 'actions']) {
    assert.deepEqual(cleared[key], [])
  }
})

test('capture operates radio, segmented choices and slider via actual controls, without persisting', async (t) => {
  const f = await experienceServer(t, { capture: true })
  const artifact = structuredClone(feeEditor)
  artifact.metadata.title = 'Control preview coverage'
  artifact.program =
    'heading = Title("Choose and adjust", "lg")\nchoice = RadioGroup($choice, [{value: "a", label: "Alpha"}, {value: "b", label: "Beta"}], "Candidate", "cards")\nmode = SegmentedControl($mode, [{value: "one", label: "One"}, {value: "two", label: "Two"}])\nvolume = Slider($volume, 0, 10, 0.5, "Volume")\nroot = Col([heading, choice, mode, volume])\n$choice = "a"\n$mode = "one"\n$volume = 2'
  artifact.stateSchema = {
    version: 1,
    fields: [
      {
        id: 'choice',
        scope: 'workspace',
        type: 'enum',
        values: ['a', 'b'],
        initial: 'a',
        nullable: false,
        meaning: 'selected candidate',
      },
      {
        id: 'mode',
        scope: 'view',
        type: 'enum',
        values: ['one', 'two'],
        initial: 'one',
        nullable: false,
        meaning: 'mode',
      },
      {
        id: 'volume',
        scope: 'workspace',
        type: 'number',
        nullable: false,
        initial: 2,
        meaning: 'volume',
      },
    ],
  }
  const d = await f.mutate('experience-draft', { artifact })
  assert.deepEqual(d.diagnostics, [])
  const target = { kind: 'draft', draftId: d.draftId, draftVersion: d.draftVersion }
  const result = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: {
      target,
      actions: [
        { type: 'select', target: 'choice', value: 'b' },
        { type: 'select', target: 'mode', value: 'two' },
        { type: 'slide', target: 'volume', value: 7.5 },
      ],
    },
  })
  assert.equal(result.captures.length, 2)
  assert.equal(result.captures[1].horizontalOverflow, false)
  assert.deepEqual(result.diagnostics.state, { choice: 'b', mode: 'two', volume: 7.5 })
  const next = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: { target },
  })
  assert.deepEqual(next.diagnostics.state, { choice: 'a', mode: 'one', volume: 2 })
  const invalid = await f.request('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: { target, actions: [{ type: 'slide', target: 'volume', value: 11 }] },
  })
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.code, 'PREVIEW_ACTION_UNAVAILABLE')
})
