import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { experienceServer } from './helpers/experience-server.js'
import { patterns } from '../src/experience/author-patterns.js'
import { experienceCaptureInput } from '../src/experience/capture-contract.js'
import { exampleTaskId } from '../src/experience/author-task-pattern.js'

test('library examples render through the authorized isolated renderer without writing content, state or task records', async (t) => {
  const f = await experienceServer(t, { capture: true })
  const db = new DatabaseSync(join(f.dir, 'workpane.sqlite'), { readOnly: true })
  t.after(() => db.close())
  const taskDb = new DatabaseSync(join(f.dir, 'tasks.sqlite'), { readOnly: true })
  t.after(() => taskDb.close())
  const taskRows = () => JSON.stringify(taskDb.prepare('SELECT * FROM task ORDER BY id').all())
  const tasksBefore = taskRows()
  const rows = () =>
    Object.fromEntries(
      ['content', 'revision', 'experience_draft', 'experience_receipt'].map((table) => [
        table,
        db.prepare('SELECT count(*) n FROM ' + table).get().n,
      ]),
    )
  const before = rows()
  for (const example of Object.keys(patterns)) {
    const result = await f.ok('/api/experience/capture', {
      workspaceId: f.workspace.id,
      input: { target: { kind: 'example', example }, width: 390, theme: 'dark' },
    })
    assert.equal(result.purpose, 'library-example')
    assert.equal(result.target.example, example)
    assert.equal(result.captures[0].horizontalOverflow, false, example)
    assert.equal(
      new Set(result.captures[0].targets).size,
      result.captures[0].targets.length,
      'preview target discovery must not spend its bound on duplicate wrappers',
    )
    if (example === 'object-comparison') {
      assert(
        !result.captures[0].targets.includes('onlinePrice'),
        'closed editor fields are not currently actionable targets',
      )
    }
    assert.ok(Buffer.from(result.captures[0].data, 'base64').length > 1000, example)
    assert.match(result.build, /^[a-f0-9]{64}$/)
  }
  const target = { kind: 'example', example: 'object-comparison' }
  const edited = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: {
      target,
      actions: [
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '5' },
      ],
    },
  })
  assert.equal(edited.diagnostics.state.onlineTotal, 5)
  assert(
    edited.captures.at(-1).targets.includes('onlinePrice'),
    'opening the editor reveals its actionable input in target discovery',
  )
  const reset = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: { target },
  })
  assert.equal(reset.diagnostics.state.onlineTotal, 140)
  assert.deepEqual(rows(), before)
  assert.equal(taskRows(), tasksBefore)
  assert.equal(
    (await f.request('/api/experience/capture', { workspaceId: f.foreign.id, input: { target } }))
      .status,
    404,
  )
  assert.equal(
    (
      await f.request(
        '/api/experience/capture',
        { workspaceId: f.workspace.id, input: { target } },
        null,
      )
    ).status,
    403,
  )
  assert.equal(
    (
      await f.request(
        '/api/experience/capture',
        { workspaceId: f.workspace.id, input: { target } },
        f.scoped,
      )
    ).status,
    403,
  )
  assert.equal(
    experienceCaptureInput.safeParse({
      target: { kind: 'example', example: 'arbitrary-code', program: 'root=Col([])' },
    }).success,
    false,
  )
})

test('only server-owned library examples may resolve synthetic task fixtures, and never mutate tasks', async (t) => {
  const f = await experienceServer(t, { capture: true })
  const db = new DatabaseSync(join(f.dir, 'tasks.sqlite'), { readOnly: true })
  t.after(() => db.close())
  const rows = () =>
    JSON.stringify(
      ['task', 'task_change', 'task_command'].map((table) =>
        db.prepare('SELECT * FROM ' + table).all(),
      ),
    )
  const before = rows()
  const input = {
    target: { kind: 'example', example: 'task-linked' },
    width: 390,
    theme: 'dark',
    actions: [{ type: 'click', target: 'currentTask:complete' }],
  }
  const capture = await f.ok('/api/experience/capture', { workspaceId: f.workspace.id, input })
  assert(
    capture.diagnostics.blockedEffects.some(
      (e) => e.type === 'would-dispatch' && e.actionId === 'finishHandoff',
    ),
  )
  assert.equal(rows(), before)
  assert.equal(db.prepare('SELECT id FROM task WHERE id=?').get(exampleTaskId), undefined)
  const copied = await f.request('/api/experience/experience-draft', {
    workspaceId: f.workspace.id,
    input: { requestId: 'fixture-is-not-real', artifact: patterns['task-linked'].artifact },
  })
  assert(
    copied.status >= 400 || copied.body.diagnostics?.length,
    'authored drafts must resolve actual authorized resources',
  )
  assert.equal(
    experienceCaptureInput.safeParse({
      ...input,
      target: { ...input.target, previewTasks: patterns['task-linked'].previewTasks },
    }).success,
    false,
  )
  assert.equal(
    (await f.request('/api/experience/capture', { workspaceId: f.foreign.id, input })).status,
    404,
  )
  assert.equal(
    (await f.request('/api/experience/capture', { workspaceId: f.workspace.id, input }, null))
      .status,
    403,
  )
  assert.equal(rows(), before)
})

test('viewing a library example cannot close the final review of a byte-identical author draft', async (t) => {
  const f = await experienceServer(t, { capture: true })
  const example = 'evidence-index'
  let d = await f.mutate('experience-draft', { artifact: patterns[example].artifact })
  const library = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: { target: { kind: 'example', example } },
  })
  assert.equal(library.sourceHash, d.sourceHash, 'exercise the identical-source edge case')
  const final = () => ({
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    sourceHash: d.sourceHash,
    scope: 'final',
    reflection: 'Protocol test only: checks proof ownership, not a human design judgment.',
    previewEvidence: {
      sourceHash: d.sourceHash,
      viewport: 390,
      observed: 'Protocol test of the actual same-build rendered image.',
    },
  })
  const rejected = await f.request('/api/experience/experience-review', {
    workspaceId: f.workspace.id,
    input: { ...final(), requestId: 'library-is-not-proof' },
  })
  assert.equal(rejected.status, 409)
  assert.equal(rejected.body.code, 'PREVIEW_REQUIRED')
  const own = await f.ok('/api/experience/capture', {
    workspaceId: f.workspace.id,
    input: { target: { kind: 'draft', draftId: d.draftId, draftVersion: d.draftVersion } },
  })
  assert.equal(own.purpose, 'authored-content')
  d = await f.mutate('experience-review', {
    draftId: d.draftId,
    expectedVersion: d.draftVersion,
    sourceHash: d.sourceHash,
    reviews: d.challenges.map((c) => ({
      scope: c.scope,
      reflection: 'Protocol test checks this example without claiming semantic visual approval.',
    })),
  })
  const accepted = await f.mutate('experience-review', final())
  assert.ok(accepted)
})
