import test from 'node:test'
import assert from 'node:assert/strict'
import { createParser, createStore, evaluateRoot, resolveStateField } from '@openuidev/lang-core'
import { library } from '../src/experience/catalog.js'
import { compileProgram } from '../src/experience/engine.js'

const program = `root = Col([direct, $filter == "all" || $filter == "one" ? panel : null, Text("anonymous")])
$filter = "all"
$amount = 7
direct = MoneyField($amount, "Direct", "元")
panel = Disclosure("Candidate", "Summary", [editor])
editor = InlineEdit("Amount", "Current quote", [nested], "", "Candidate")
nested = MoneyField($amount, "Nested", "元")`
const stateSchema = {
  version: 1,
  fields: [
    {
      id: 'filter',
      type: 'string',
      nullable: false,
      initial: 'all',
      scope: 'view',
      meaning: 'visible group',
    },
    {
      id: 'amount',
      type: 'number',
      nullable: true,
      initial: 7,
      scope: 'workspace',
      meaning: 'exact amount',
    },
  ],
}
const elements = (value) => {
  if (!value || typeof value !== 'object') {
    return []
  }
  return [...(value.type === 'element' ? [value] : []), ...Object.values(value).flatMap(elements)]
}

test('conditional descendants retain declared provenance, distinct from anonymous paths', () => {
  const compiled = compileProgram(program, { stateSchema })
  assert.deepEqual(compiled.diagnostics, [])
  const declarations = new Set(compiled.statements.map((s) => s.id))
  const parsed = createParser(library.toJSONSchema()).parse(program)
  const store = createStore()
  store.initialize({ $filter: 'all', $amount: 7 }, {})
  const ctx = { getState: store.get, resolveRef: () => null }
  const render = () => elements(evaluateRoot(parsed, { library, store, ctx }))
  const initial = render()
  for (const id of ['direct', 'panel', 'editor', 'nested']) {
    const el = initial.find((e) => (e.statementId ?? e.componentId) === id)
    assert(el, id + ' retains a stable declared identity')
    assert(declarations.has(el.statementId ?? el.componentId))
  }
  const anonymous = initial.find((e) => e.typeName === 'Text')
  assert(anonymous.componentId, 'anonymous elements also have upstream provenance')
  assert(
    !declarations.has(anonymous.componentId),
    'anonymous component paths are not host annotation statements',
  )
  const inputs = initial.filter((e) => e.typeName === 'MoneyField')
  assert.deepEqual(
    inputs.map((e) => e.props.value.target),
    ['$amount', '$amount'],
    'state-target inference alone cannot distinguish the two declared inputs',
  )
  assert.notEqual(inputs[0].componentId, inputs[1].componentId)

  // The conditional subtree must keep its actual reactive binding, independent
  // of the host's restored target/annotation ID; hiding does not reset State.
  for (const value of [0, null, 139.9]) {
    const nested = render().find((e) => e.componentId === 'nested')
    const field = resolveStateField(
      'nested',
      nested.props.value,
      store,
      ctx,
      () => undefined,
      () => assert.fail('must not fall back to unbound local form state'),
    )
    assert.equal(field.isReactive, true)
    field.setValue(value)
    assert.equal(store.get('$amount'), value)
    store.set('$filter', 'none')
    assert(!render().some((e) => e.componentId === 'panel'))
    store.set('$filter', 'one')
    const reopened = render().find((e) => e.componentId === 'nested')
    assert.equal(
      resolveStateField(
        'nested',
        reopened.props.value,
        store,
        ctx,
        () => undefined,
        () => {},
      ).value,
      value,
    )
  }
  store.dispose()
})
