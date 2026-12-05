import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { validateArtifact } from '../src/experience/engine.js'
import { getAuthorPackage, FORMAT, RUNTIME, CATALOG } from '../src/experience/catalog.js'
import { reconcilePolicy } from '../src/experience/policy.js'
const taskId = randomUUID()
const otherId = randomUUID()
export const taskArtifact = () => ({
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  program: 'root = Col([task])\ntask = TaskRef("check", "complete")',
  stateSchema: { version: 1, fields: [] },
  sources: [{ id: 'check', type: 'task', taskId }],
  actions: [{ id: 'complete', type: 'task.complete', taskId }],
  assets: [],
  designBrief: {
    readerGoal: 'Read current task',
    consequence: 'Do not invent completion',
    firstScreen: 'Task and explicit action',
  },
})
test('TaskRef declares a task source and an optional completion of the same task', () => {
  const a = taskArtifact()
  assert.deepEqual(validateArtifact(a).diagnostics, [])
  a.program = 'root = TaskRef("check")'
  assert.deepEqual(validateArtifact(a).diagnostics, [])
  for (const source of [
    [],
    [{ id: 'check', type: 'content', contentId: otherId, revisionId: randomUUID() }],
  ]) {
    const result = validateArtifact({ ...a, sources: source })
    assert(result.diagnostics.some((d) => d.code === 'TASK_SOURCE_REQUIRED'))
  }
  for (const actions of [
    [],
    [{ id: 'complete', type: 'task.complete', taskId: otherId }],
    [{ id: 'complete', type: 'content.navigate', contentId: otherId }],
  ]) {
    assert(
      validateArtifact({ ...taskArtifact(), actions }).diagnostics.some(
        (d) => d.code === 'TASK_ACTION_MISMATCH',
      ),
    )
  }
  const dynamic = {
    ...a,
    program: 'root = TaskRef($source)\n$source = "check"',
    stateSchema: {
      version: 1,
      fields: [
        {
          id: 'source',
          type: 'string',
          scope: 'view',
          nullable: false,
          initial: 'check',
          meaning: 'test',
        },
      ],
    },
  }
  assert(validateArtifact(dynamic).diagnostics.some((d) => d.code === 'TASK_SOURCE_REQUIRED'))
  assert(getAuthorPackage(['data']).prompt.includes('never copy task status into page State'))
})
test('TaskRef source and action are tracked in local review fingerprints', () => {
  const a = taskArtifact()
  const report = validateArtifact(a)
  const entry = report.index.find((s) => s.id === 'task')
  assert.deepEqual(entry.resources.sources, ['check'])
  assert.deepEqual(entry.resources.actions, ['complete'])
  const draft = { artifact: a }
  reconcilePolicy(draft, report)
  const before = draft.challenges.find((s) => s.scope === 'task')
  const b = structuredClone(a)
  b.sources[0].version = 2
  const updated = { artifact: b }
  reconcilePolicy(updated, validateArtifact(b))
  const after = updated.challenges.find((s) => s.scope === 'task')
  assert(before)
  assert.notEqual(before.fingerprint, after.fingerprint)
})
