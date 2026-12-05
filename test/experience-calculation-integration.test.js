import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from '../src/store.js'
import { FORMAT } from '../src/experience/catalog.js'
import { compileProgram, validateArtifact, validateRuntimeState } from '../src/experience/engine.js'
import { createIsolatedValidator } from '../src/experience/engine-worker.js'
import { materializeArtifact } from '../src/experience/calculation-materialize.js'
import { executeCalculations } from '../src/experience/calculation-core.js'
const number = { type: 'number', nullable: false }
const artifact = () => ({
  format: FORMAT,
  metadata: { title: 'Computed points' },
  program:
    'root = Col([Svg(@Each($derived_points,"p",Circle(p.x * 2,p.y,2)),"0 0 100 100","Dots")])',
  stateSchema: {
    version: 1,
    fields: [{ id: 'n', ...number, scope: 'view', meaning: 'Point count', initial: 3 }],
  },
  calculations: [
    {
      id: 'points',
      inputs: ['n'],
      source: '({n})=>Array.from({length:n},(_,i)=>({x:i,y:i+1}))',
      output: {
        type: 'array',
        nullable: false,
        maxItems: 100,
        items: { type: 'object', nullable: false, properties: { x: number, y: number } },
      },
    },
  ],
  sources: [],
  assets: [],
  actions: [],
  designBrief: {
    readerGoal: 'Explore points',
    consequence: 'Wrong coordinates',
    firstScreen: 'Diagram',
  },
})
test('computed shapes propagate through Each and Member without invented record IDs', async () => {
  const a = artifact()
  const { values } = await executeCalculations(a, { n: 3 })
  const m = materializeArtifact(a, values)
  assert.equal(m.stateSchema, a.stateSchema)
  assert.equal(m.authoredProgram, a.program)
  assert.ok(m.program.includes('$derived_points ='))
  const c = compileProgram(a.program, {
    stateSchema: a.stateSchema,
    derivedFields: m.derivedFields,
    derivedValues: values,
  })
  assert.deepEqual(c.diagnostics, [])
  assert.equal(c.cost.nodes, 102)
  assert.equal(c.index.length, 1)
  assert.deepEqual(
    compileProgram(m.program, {
      stateSchema: m.stateSchema,
      derivedFields: m.derivedFields,
      derivedValues: values,
      authoredProgram: m.authoredProgram,
    }).diagnostics,
    [],
  )
  assert.deepEqual(validateArtifact(a, { derivedValues: values }).diagnostics, [])
  assert.ok(validateArtifact(a).diagnostics.some((d) => d.code === 'CALCULATION_REQUIRED'))
  assert.equal(validateRuntimeState(c, { n: 3 }).ok, true)
})
test('derived declarations, controls, Set and Reset cannot write results', async () => {
  const a = artifact()
  const { values } = await executeCalculations(a, { n: 3 })
  const m = materializeArtifact(a, values)
  for (const source of [
    '$derived_points = []\nroot = Col([])',
    'root = KeyedRows($derived_points)',
    'root = Button("Set",@Set($derived_points,[]))',
    'root = Button("Reset",@Reset($derived_points))',
  ]) {
    assert.ok(
      compileProgram(source, {
        stateSchema: a.stateSchema,
        derivedFields: m.derivedFields,
        derivedValues: values,
      }).diagnostics.some((d) => d.code === 'DERIVED_READ_ONLY'),
      source,
    )
  }
  a.stateSchema.fields.push({
    id: 'derived_fake',
    ...number,
    scope: 'view',
    initial: 1,
    meaning: 'bad',
  })
  assert.ok(
    validateArtifact(a, { derivedValues: values }).diagnostics.some(
      (d) => d.code === 'DERIVED_READ_ONLY',
    ),
  )
})
test('worker calculates defaults, preserves authored source and reports invalid computations', async () => {
  const worker = createIsolatedValidator()
  try {
    const a = artifact()
    const r = await worker.validate(a)
    assert.deepEqual(r.diagnostics, [])
    assert.deepEqual(r.artifact, a)
    assert.equal(r.index.length, 2)
    const derived = r.index.find((x) => x.id === '$derived_points')
    assert.deepEqual(derived.dependencies, ['$n'])
    assert.equal(derived.kind, 'calculation')
    const bad = structuredClone(a)
    bad.calculations[0].source = '()=>{while(true){}}'
    const b = await worker.validate(bad)
    assert.ok(b.diagnostics.some((d) => d.code === 'CALCULATION_BUDGET'))
    const unknown = structuredClone(a)
    unknown.calculations[0].inputs = ['missing']
    assert.ok(
      (await worker.validate(unknown)).diagnostics.some((d) => d.code === 'CALCULATION_INPUT'),
    )
  } finally {
    worker.close()
  }
})
test('real draft validation and calculation patch invalidate dependent review', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'experience-calc-'))
  const store = openStore(dir)
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const workspace = store.createWorkspace({ title: 'Calculations' }, 'owner').id
  let seq = 0
  const mutate = (op, data) =>
    store.experience.execute(workspace, 'owner', 'experience-' + op, {
      requestId: 'calc-' + ++seq,
      ...data,
    })
  const a = artifact()
  let d = await mutate('draft', { artifact: a })
  assert.deepEqual(d.diagnostics, [])
  assert.equal(d.artifact.program, a.program)
  assert.ok(d.challenges.some((c) => c.scope === '$derived_points'))
  for (const scope of ['root', '$derived_points']) {
    d = await mutate('review', {
      draftId: d.draftId,
      expectedVersion: d.draftVersion,
      sourceHash: d.sourceHash,
      scope,
      reflection: 'Checked actual point coordinates, count, and source formula.',
    })
  }
  const old = d.sourceHash
  const calculations = structuredClone(a.calculations)
  calculations[0].source = '({n})=>Array.from({length:n},(_,i)=>({x:i+1,y:i+2}))'
  d = await mutate('patch', { draftId: d.draftId, expectedVersion: d.draftVersion, calculations })
  assert.deepEqual(d.diagnostics, [])
  assert.notEqual(d.sourceHash, old)
  assert.equal(d.challenges.find((c) => c.scope === 'root').reflection, null)
  assert.equal(d.challenges.find((c) => c.scope === '$derived_points').reflection, null)
  const bad = artifact()
  bad.calculations[0].source = '()=>42'
  const b = await mutate('draft', { artifact: bad })
  assert.ok(b.diagnostics.some((x) => x.code === 'CALCULATION_OUTPUT'))
})
test('nested output bounds and nullable members remain conservative', () => {
  const output = {
    id: 'derived_data',
    type: 'object',
    nullable: false,
    properties: {
      rows: {
        type: 'array',
        nullable: false,
        maxItems: 4,
        items: {
          type: 'object',
          nullable: false,
          properties: {
            n: number,
            unknown: { ...number, nullable: true },
            nested: { type: 'array', nullable: false, maxItems: 3, items: number },
          },
        },
      },
    },
  }
  const opts = { derivedFields: [output], derivedValues: { derived_data: { rows: [] } } }
  const c = compileProgram(
    'root = Text(@Count(@Each($derived_data.rows,"r",@Each(r.nested,"x",x * 2))))',
    opts,
  )
  assert.deepEqual(c.diagnostics, [])
  assert.ok(c.cost.work < 1000)
  const bad = compileProgram(
    'root = Text(@Count(@Each($derived_data.rows,"r",r.unknown * 2)))',
    opts,
  )
  assert.ok(bad.diagnostics.some((d) => d.code === 'UNSAFE_ARITHMETIC'))
})
test('filtered and sorted derived collections retain item shapes', () => {
  const a = artifact()
  const derivedFields = [{ ...a.calculations[0].output, id: 'derived_points' }]
  const c = compileProgram(
    'root = Text(@Count(@Each(@Sort(@Filter($derived_points,"x",">",0),"y"),"p",p.x * 2)))',
    { derivedFields, derivedValues: { derived_points: [] } },
  )
  assert.deepEqual(c.diagnostics, [])
  assert.ok(c.cost.work < 10000)
})
