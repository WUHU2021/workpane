import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { experienceServer } from './helpers/experience-server.js'
import { FORMAT, RUNTIME, CATALOG } from '../src/experience/catalog.js'

test('TaskRef captures authorized task, blocks preview completion, then completes via versioned host action', async (t) => {
  const f = await experienceServer(t, { capture: true })
  const artifact = {
    format: FORMAT,
    runtime: RUNTIME,
    catalog: CATALOG,
    program: 'root = TaskRef("check", "complete")',
    metadata: { title: 'TaskRef HTTP fixture' },
    stateSchema: { version: 1, fields: [] },
    sources: [{ id: 'check', type: 'task', taskId: f.task.id }],
    actions: [{ id: 'complete', type: 'task.complete', taskId: f.task.id }],
    assets: [],
    designBrief: {
      readerGoal: 'Read authoritative task',
      consequence: 'Avoid fake completion',
      firstScreen: 'Task and explicit action',
    },
  }
  let d = await f.mutate('experience-draft', { artifact })
  assert.deepEqual(d.diagnostics, [])
  const capture = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: {
      target: { kind: 'draft', draftId: d.draftId, draftVersion: d.draftVersion },
      width: 390,
      height: 844,
      theme: 'light',
      actions: [{ type: 'click', target: 'root:complete' }],
    },
  })
  assert.equal(capture.captures.length, 2)
  assert.equal(capture.captures[1].horizontalOverflow, false)
  assert(
    capture.diagnostics.blockedEffects.some(
      (e) => e.type === 'would-dispatch' && e.actionId === 'complete',
    ),
  )
  for (const c of d.challenges.filter((c) => !c.reflection)) {
    d = await f.mutate('experience-review', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      sourceHash: d.sourceHash,
      scope: c.scope,
      reflection:
        'Synthetic TaskRef test checks real source identity and an explicit completion isolated from page edits.',
    })
  }
  d = await f.mutate('experience-review', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    sourceHash: d.sourceHash,
    scope: 'final',
    reflection: 'Actual capture and would-dispatch were checked; no live mutation from preview.',
    previewEvidence: {
      sourceHash: d.sourceHash,
      viewport: 390,
      observed:
        'Actual TaskRef root capture clicked stable complete target; no horizontal overflow. Automated check, no visual quality claim.',
    },
  })
  const p = await f.mutate('experience-commit', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
  })
  const ref = { workspaceId: f.workspace.id, contentId: p.contentId, revisionId: p.revisionId }
  const context = await f.ok('/api/experience/context', ref)
  assert.equal(context.tasks[f.task.id].state, 'open')
  const command = {
    ...ref,
    actionId: 'complete',
    expectedVersion: context.tasks[f.task.id].version,
    requestId: randomUUID(),
  }
  const done = await f.ok('/api/experience/action', command)
  assert.equal(done.task.state, 'completed')
  assert.deepEqual(await f.ok('/api/experience/action', command), done)
  assert.equal((await f.ok('/api/experience/context', ref)).tasks[f.task.id].state, 'completed')
  const conflict = await f.request('/api/experience/action', {
    ...command,
    requestId: randomUUID(),
  })
  assert.equal(conflict.status, 409)
  assert.equal((await f.request('/api/experience/context', ref, null)).status, 403)
  assert.equal(
    (await f.request('/api/experience/context', { ...ref, workspaceId: f.foreign.id })).status,
    404,
  )
  const missing = structuredClone(artifact)
  missing.sources[0].taskId = randomUUID()
  missing.actions[0].taskId = missing.sources[0].taskId
  const denied = await f.request('/api/experience/experience-draft', {
    workspaceId: f.workspace.id,
    input: { artifact: missing, requestId: randomUUID() },
  })
  assert(denied.status >= 400 || denied.body.diagnostics?.length)
})
