import test from 'node:test'
import assert from 'node:assert/strict'
import { validateArtifact } from '../src/experience/engine.js'
import { FORMAT } from '../src/experience/catalog.js'
import { POLICY, digest, reconcilePolicy } from '../src/experience/policy.js'

const artifact = () => ({
  format: FORMAT,
  metadata: { title: 'Compare confirmed quotes' },
  program: [
    '$amount = null',
    'label = Title("Enter confirmed quote", "lg")',
    'input = MoneyField($amount,"Quote")',
    'result = Text($amount == null ? "Still unknown" : "Known quote")',
    'summary = Col([label])',
    'quote = Card([summary,input,result])',
    'historyLabel = Text("Previous source")',
    'history = Card([historyLabel])',
    'layout = Grid([quote,history],2)',
    'root = Col([layout])',
  ].join('\n'),
  stateSchema: {
    version: 1,
    fields: [
      {
        id: 'amount',
        scope: 'workspace',
        type: 'number',
        nullable: true,
        initial: null,
        meaning: 'Confirmed quote',
        unit: 'USD',
      },
      {
        id: 'unused',
        scope: 'workspace',
        type: 'string',
        nullable: false,
        initial: '',
        meaning: 'Unrendered optional note',
      },
    ],
  },
  sources: [],
  assets: [],
  actions: [],
  calculations: [],
  designBrief: {
    readerGoal: 'Compare known quotes',
    consequence: 'Avoid an incomplete total',
    firstScreen: 'Quote and immediate result',
  },
})
function review(draft) {
  const report = validateArtifact(draft.artifact, { derivedValues: { derived_total: 20 } })
  assert.deepEqual(report.diagnostics, [])
  draft.artifact = report.value
  reconcilePolicy(draft, report)
  return { draft, report }
}
const fresh = (a) => review({ artifact: a ?? artifact() }).draft
const byScope = (draft) => Object.fromEntries(draft.challenges.map((c) => [c.scope, c]))
function approve(draft) {
  for (const c of draft.challenges) {
    c.reflection = 'Concrete evidence for ' + c.scope
  }
  draft.final = { sourceHash: draft.sourceHash }
  return draft
}
function patched(draft, change) {
  const next = structuredClone(draft)
  change(next.artifact)
  return review(next).draft
}
const invalidated = (before, after) =>
  after.challenges
    .filter((c) => byScope(before)[c.scope]?.challengeId !== c.challengeId)
    .map((c) => c.scope)
    .sort()

test('explicit visual regions cover ordinary leaves and all state without title-wrapper reviews', () => {
  const { draft, report } = review({ artifact: artifact() })
  assert.equal(draft.policyVersion, POLICY)
  assert.deepEqual(
    draft.challenges.map((c) => c.scope),
    ['design', 'quote', 'history', 'layout', 'root', '@interaction'],
  )
  const scopes = byScope(draft)
  assert.deepEqual(scopes.quote.coveredStatements, [
    '$amount',
    'input',
    'label',
    'quote',
    'result',
    'summary',
  ])
  assert.deepEqual(scopes.layout.dependsOn, ['history', 'quote'])
  assert.deepEqual(scopes.root.coveredState, ['amount', 'unused'])
  assert.deepEqual(scopes['@interaction'].coveredState, ['amount'])
  assert.ok(!scopes.summary && !scopes.$amount && !scopes.label)
  assert.deepEqual(scopes.root.coveredStatements, report.index.map((s) => s.id).sort())
  assert.deepEqual(report.index.find((s) => s.id === 'summary').components, ['Col'])
  assert.equal(report.index.find((s) => s.id === 'summary').reviewGroup, null)
  assert.match(scopes.design.prompt, /Keep only differences that change this decision together/)
  assert.match(scopes.quote.prompt, /current judgment before scanning many fields/)
  assert.match(
    scopes['@interaction'].prompt,
    /complete\/confirmed claims whose evidence no longer applies/,
  )
})

test('label edits invalidate their region and ancestors but preserve unrelated regions and interaction', () => {
  const before = approve(fresh())
  const after = patched(
    before,
    (a) => (a.program = a.program.replace('Enter confirmed quote', 'Confirm the quote')),
  )
  assert.deepEqual(invalidated(before, after), ['layout', 'quote', 'root'])
  assert.equal(after.final, null)
  assert.ok(byScope(after).history.reflection)
  assert.ok(byScope(after)['@interaction'].reflection)
  assert.equal(after.sourceHash, digest(after.artifact))
})

test('field schema changes invalidate dependent regions and interaction even without a State declaration', () => {
  const before = approve(fresh())
  const after = patched(
    before,
    (a) => (a.stateSchema.fields[0].meaning = 'Verified quote with shipping'),
  )
  assert.deepEqual(invalidated(before, after), ['@interaction', 'layout', 'quote', 'root'])
  const initial = patched(before, (a) => {
    a.stateSchema.fields[0].initial = 0
    a.program = a.program.replace('$amount = null', '$amount = 0')
  })
  assert.deepEqual(invalidated(before, initial), ['@interaction', 'layout', 'quote', 'root'])
  const noDeclaration = approve(
    fresh({ ...artifact(), program: artifact().program.replace('$amount = null\n', '') }),
  )
  const changed = patched(
    noDeclaration,
    (a) => (a.stateSchema.fields[0].meaning = 'Changed meaning without a declaration'),
  )
  assert.deepEqual(invalidated(noDeclaration, changed), ['@interaction', 'layout', 'quote', 'root'])
  assert.deepEqual(byScope(changed).quote.coveredState, ['amount'])
})

test('calculation source and input boundary edits reopen their independent review plus consumers', () => {
  const a = artifact()
  a.stateSchema.fields.push({
    id: 'quantity',
    type: 'number',
    nullable: false,
    scope: 'view',
    initial: 2,
    meaning: 'Requested units',
  })
  a.calculations = [
    {
      id: 'total',
      inputs: ['quantity'],
      source: '({quantity})=>quantity*10',
      output: { type: 'number', nullable: false },
    },
  ]
  a.program = a.program.replace(
    'result = Text($amount == null ? "Still unknown" : "Known quote")',
    'result = Text($derived_total + " units")',
  )
  const before = approve(fresh(a))
  assert.deepEqual(byScope(before).$derived_total.coveredState, ['quantity'])
  assert.match(
    byScope(before).$derived_total.prompt,
    /Independently derive one normal result and meaningful boundary/,
  )
  assert.match(byScope(before).$derived_total.prompt, /changed inputs exceed the evidence’s scope/)
  const changed = patched(before, (a) => (a.calculations[0].source = '({quantity})=>quantity*11'))
  assert.deepEqual(invalidated(before, changed), ['$derived_total', 'layout', 'quote', 'root'])
  const input = patched(
    before,
    (a) =>
      (a.stateSchema.fields.find((f) => f.id === 'quantity').meaning = 'Minimum requested units'),
  )
  assert.deepEqual(invalidated(before, input), ['$derived_total', 'layout', 'quote', 'root'])
  assert.ok(byScope(input).history.reflection)
})

test('unrendered declarations and resources stay in root coverage without invalidating unrelated visual regions', () => {
  const a = artifact()
  a.program += '\nunrendered = Text("Not currently mounted")'
  const before = approve(fresh(a))
  assert.ok(byScope(before).root.unrenderedStatements.includes('unrendered'))
  const changed = patched(
    before,
    (a) => (a.stateSchema.fields.find((f) => f.id === 'unused').meaning = 'Optional record note'),
  )
  assert.deepEqual(invalidated(before, changed), ['root'])
  const source = patched(before, (a) =>
    a.sources.push({
      id: 'evidence',
      type: 'content',
      contentId: 'synthetic',
      revisionId: 'fixed',
    }),
  )
  assert.deepEqual(invalidated(before, source), ['root'])
  const detached = patched(
    before,
    (a) =>
      (a.program = a.program.replace('Not currently mounted', 'Retained unmounted explanation')),
  )
  assert.deepEqual(invalidated(before, detached), ['root'])
})

test('referenced resource changes invalidate consumers while unrelated resource changes stay at root', () => {
  const a = artifact()
  a.assets = [
    { id: 'photo', revisionId: 'v1' },
    { id: 'unusedPhoto', revisionId: 'v1' },
  ]
  a.program = a.program.replace(
    'historyLabel = Text("Previous source")',
    'historyLabel = AssetImage("photo","Source photo")',
  )
  const before = approve(fresh(a))
  const changed = patched(before, (a) => (a.assets[0].revisionId = 'v2'))
  assert.deepEqual(invalidated(before, changed), ['history', 'layout', 'root'])
  const unused = patched(before, (a) => (a.assets[1].revisionId = 'v2'))
  assert.deepEqual(invalidated(before, unused), ['root'])
})

test('137 named statements reduce to meaningful visual scopes without losing coverage', () => {
  const a = artifact()
  a.stateSchema.fields = Array.from({ length: 12 }, (_, i) => ({
    id: 'n' + i,
    type: 'number',
    nullable: false,
    scope: 'view',
    meaning: 'Parameter ' + i,
    initial: i,
  }))
  const declarations = a.stateSchema.fields.map((f) => '$' + f.id + ' = ' + f.initial)
  const leaves = Array.from(
    { length: 120 },
    (_, i) => `label${i} = Text("Reading ${i}: " + $n${i % 12})`,
  )
  const cards = Array.from(
    { length: 4 },
    (_, i) =>
      `region${i} = Card([${Array.from({ length: 30 }, (_, j) => 'label' + (i * 30 + j)).join(',')}])`,
  )
  a.program = [
    ...declarations,
    ...leaves,
    ...cards,
    'root = Col([region0,region1,region2,region3])',
  ].join('\n')
  const { draft, report } = review({ artifact: a })
  assert.equal(report.index.length, 137)
  assert.equal(draft.challenges.length, 6)
  assert.equal(byScope(draft).root.coveredStatements.length, 137)
  for (let i = 0; i < 120; i++) {
    assert.ok(byScope(draft)['region' + Math.floor(i / 30)].coveredStatements.includes('label' + i))
  }
  for (const field of a.stateSchema.fields) {
    assert.ok(byScope(draft).root.coveredState.includes(field.id))
  }
})

test('policy version changes discard previous semantic attestations while unchanged current scopes retain them', () => {
  const current = approve(fresh())
  const again = review(structuredClone(current)).draft
  assert.deepEqual(again.challenges, current.challenges)
  const old = structuredClone(current)
  old.policyVersion = 'workpane.experience-policy/8'
  old.challenges = old.challenges.map((c) => ({
    ...c,
    fingerprint: digest([c.scope, 'old-policy']),
  }))
  reconcilePolicy(old, validateArtifact(old.artifact))
  assert.equal(old.policyVersion, POLICY)
  assert.ok(old.challenges.every((c) => c.reflection === null))
  assert.equal(old.final, null)
})

test('named visual boundaries inside branches group by AST and reserved scope names remain unambiguous', () => {
  const a = artifact()
  a.program = [
    'titleOnly = Col([Text("Small heading")])',
    'design = Card([titleOnly])',
    'plot = true ? Svg([Circle(10,10,2)],"0 0 20 20","Point") : Svg([],"0 0 20 20","Empty")',
    'details = Disclosure("Details","Point evidence",[plot])',
    'root = Col([design, details])',
  ].join('\n')
  const { draft, report } = review({ artifact: a })
  const scopes = byScope(draft)
  assert.deepEqual(
    draft.challenges.map((c) => c.scope),
    ['design', 'statement:design', 'plot', 'details', 'root'],
  )
  assert.deepEqual(scopes['statement:design'].coveredStatements, ['design', 'titleOnly'])
  assert.deepEqual(scopes.plot.boundaries, ['Svg'])
  assert.deepEqual(scopes.details.dependsOn, ['plot'])
  assert.equal(report.index.find((s) => s.id === 'titleOnly').reviewGroup, null)
})
