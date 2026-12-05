import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { experienceAuthor } from '../src/experience/author.js'
import { FORMAT, RUNTIME, CATALOG } from '../src/experience/catalog.js'
import { validateArtifact } from '../src/experience/engine.js'
import { POLICY, reconcilePolicy } from '../src/experience/policy.js'
const store = { getWorkspace: () => ({ id: 'synthetic' }) }
const fields = [
  {
    id: 'quote',
    scope: 'workspace',
    type: 'number',
    nullable: true,
    initial: null,
    meaning: 'Confirmed quoted amount',
    unit: 'USD',
  },
  {
    id: 'quantity',
    scope: 'view',
    type: 'number',
    nullable: true,
    initial: null,
    meaning: 'Scenario requested quantity',
  },
]
const artifact = (program) => ({
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  metadata: { title: 'Read facts, edit locally' },
  program,
  stateSchema: { version: 1, fields },
  sources: [],
  assets: [],
  actions: [],
  designBrief: {
    readerGoal: 'Compare the quoted amount',
    consequence: 'Choose within the stated scope',
    firstScreen: 'Current quote and actual next step',
  },
})

test('single-component discovery returns the deployed exact schemas with readable/editable use and avoid guidance', () => {
  for (const name of ['FactRow', 'InlineEdit', 'ObjectPanel']) {
    const result = experienceAuthor(store, 'synthetic', 'test', 'experience-catalog', {
      component: name,
    })
    assert.equal(result.catalog, CATALOG)
    assert.equal(result.component, name)
    assert.ok(result.schema.properties)
    assert.ok(result.guidance.use.length > 30)
    assert.ok(result.guidance.avoid.length > 30)
  }
  const simple = experienceAuthor(store, 'synthetic', 'test', 'experience-catalog', {
    component: 'Text',
  })
  assert.equal(simple.guidance, undefined)
  const start = experienceAuthor(store, 'synthetic', 'test', 'design-start', {
    intent: 'Compare a confirmed quote',
  })
  assert.equal(start.policy, POLICY)
  assert.equal(start.saveModel.persistence, 'explicit-host-save')
  assert.deepEqual(Object.keys(start.presentationGuidance), [
    'TaskRef',
    'FactRow',
    'InlineEdit',
    'ObjectPanel',
    'MoneyField',
    'NullableField',
    'Slider',
  ])
  assert.ok(Object.keys(start).indexOf('examples') < Object.keys(start).indexOf('authorPackage'))
  assert.equal(start.principles.length, 6)
  for (const mechanism of start.mechanisms) {
    assert.ok(start.examples.some((example) => example.id === mechanism.example))
    for (const component of mechanism.inspect) {
      assert.ok(
        experienceAuthor(store, 'synthetic', 'test', 'experience-catalog', { component }).schema
          .properties,
      )
    }
  }
  for (const example of start.examples) {
    assert.deepEqual(example.previewRequest.target, { kind: 'example', example: example.id })
    assert.equal(example.artifact, undefined)
    assert.ok(example.use && example.avoid)
    assert.ok(example.mechanism)
  }
})

test('comparison guidance is discoverable before authoring without expanding the short principle list or requiring a template', () => {
  const start = experienceAuthor(store, 'synthetic', 'test', 'design-start', {
    intent: 'Decide between the supported options',
    groups: ['layout'],
  })
  const catalog = experienceAuthor(store, 'synthetic', 'test', 'experience-catalog', {
    groups: ['layout'],
  })
  assert.equal(start.principles.length, 6)
  assert.ok(start.principles.join('').length <= 500, 'keep caller steering short')
  assert.match(start.startHere, /candidates and deciding differences before editing details/)
  assert.match(start.principles.join('\n'), /多个候选/)
  assert.match(start.principles.join('\n'), /不限定表格或卡片/)
  assert.match(start.principles.join('\n'), /已失效证据/)
  assert.match(
    catalog.prompt,
    /current judgment, consequence and next action before a dense comparison/,
  )
  assert.match(catalog.prompt, /summaries, status and next steps aligned/)
  assert.deepEqual(start.authorPackage.schema, catalog.schema)
  assert.deepEqual(start.authorPackage.artifactSchema, catalog.artifactSchema)
  assert.equal(start.runtime, RUNTIME)
  assert.equal(start.catalog, CATALOG)
})

test('Standards and author guide list every discoverable example with honest Task preview semantics', () => {
  const start = experienceAuthor(store, 'synthetic', 'test', 'design-start', {
    intent: 'Inspect the available mechanisms',
  })
  const standards = readFileSync(new URL('../docs/STANDARDS.md', import.meta.url), 'utf8')
  const guide = readFileSync(new URL('../docs/EXPERIENCE.md', import.meta.url), 'utf8')
  const examples = standards.split('<!-- topic: examples -->')[1].split('最小静态 artifact')[0]
  const available = guide.split('Request a runnable pattern with')[1].split('\n\n')[0]
  for (const example of start.examples) {
    assert.ok(examples.includes(example.id), example.id + ' missing from Standards')
    assert.ok(available.includes(example.id), example.id + ' missing from author guide')
  }
  assert.doesNotMatch(examples, /逐步播放/, 'the dimensional example has no Playback')
  for (const section of [examples, available]) {
    assert.match(section, /would-dispatch/)
    assert.match(section, /fixture/)
  }
  assert.match(guide, /TaskRef\(sourceId, actionId\?\)/)
  assert.match(guide, /declared `type:"task"` source/)
  assert.match(guide, /task\.complete` for that same task/)
})

test('documented source fragments compile against deployed APIs and retain state declarations', () => {
  const doc = readFileSync(new URL('../docs/EXPERIENCE.md', import.meta.url), 'utf8')
  const fragment = doc.match(/```text\n(quoteFact = [\s\S]*?)\n```/)[1]
  const report = validateArtifact(
    artifact(fragment + '\nroot = Col([quoteFact, quoteEdit, option, quantity])'),
  )
  assert.deepEqual(report.diagnostics, [])
  assert.deepEqual(report.index.find((s) => s.id === 'quoteFact').boundaries, [])
  assert.deepEqual(report.index.find((s) => s.id === 'quoteEdit').boundaries, ['InlineEdit'])
  assert.deepEqual(report.index.find((s) => s.id === 'option').boundaries, ['ObjectPanel'])
  assert.equal(report.index.find((s) => s.id === 'option').interaction, true)
  const d = { artifact: report.value }
  reconcilePolicy(d, report)
  assert.deepEqual(
    d.challenges.map((c) => c.scope),
    ['design', 'quoteEdit', 'option', 'root', '@interaction'],
  )
  assert.ok(d.challenges.find((c) => c.scope === 'root').coveredStatements.includes('quoteFact'))
  assert.deepEqual(d.challenges.find((c) => c.scope === 'option').coveredState, ['quote'])
})

test('read-only object facts create a visual scope without an invented interaction requirement', () => {
  const a = artifact(
    'fact = FactRow("Confirmed quote", 0, "Explicitly no fee", "amount")\nobject = ObjectPanel("A","Written evidence","Confirmed",[fact],"Read the evidence")\nroot = Col([object])',
  )
  const report = validateArtifact(a)
  assert.deepEqual(report.diagnostics, [])
  assert.equal(report.index.find((s) => s.id === 'object').interaction, false)
  const d = { artifact: report.value }
  reconcilePolicy(d, report)
  assert.deepEqual(
    d.challenges.map((c) => c.scope),
    ['design', 'object', 'root'],
  )
  assert.ok(d.challenges.find((c) => c.scope === 'object').coveredStatements.includes('fact'))
})

test('editable object children supplied by reference remain in interaction and visual dependency closure', () => {
  const a = artifact(
    'editors = [MoneyField($quote,"Confirmed quote","USD")]\nobject = ObjectPanel("A","Written quote","Amount pending",[FactRow("Quoted amount",$quote)],"Confirm quote",editors)\nroot = Col([object])',
  )
  const report = validateArtifact(a)
  assert.deepEqual(report.diagnostics, [])
  const d = { artifact: report.value }
  reconcilePolicy(d, report)
  assert.equal(report.index.find((s) => s.id === 'object').interaction, true)
  assert.ok(d.challenges.find((c) => c.scope === 'object').coveredStatements.includes('editors'))
  assert.deepEqual(d.challenges.find((c) => c.scope === '@interaction').coveredState, ['quote'])
})
