import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate } from '@openuidev/lang-core'
import {
  compileProgram,
  validateArtifact,
  createRuntimeGuard,
  mergeStatementEdits,
} from '../src/experience/engine.js'
import {
  safeFunctions,
  FORMAT,
  RUNTIME,
  CATALOG,
  getAuthorPackage,
} from '../src/experience/catalog.js'
const schema = {
  version: 1,
  fields: [
    {
      id: 'amount',
      scope: 'workspace',
      type: 'number',
      nullable: true,
      initial: null,
      meaning: 'Price',
      unit: 'USD',
    },
  ],
}
const artifact = (program) => ({
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  program,
  stateSchema: schema,
  sources: [],
  assets: [],
  actions: [],
  designBrief: { readerGoal: 'Compare', consequence: 'Overspend', firstScreen: 'Decision' },
})
test('explicit null scope overrides saved default including nested updates', () => {
  assert.equal(
    evaluate({ k: 'StateRef', n: '$value' }, { extraScope: { $value: null }, getState: () => 12 }),
    null,
  )
  assert.deepEqual(
    evaluate(
      { k: 'Obj', entries: [['amount', { k: 'StateRef', n: '$value' }]] },
      { extraScope: { $value: null }, getState: () => 12 },
    ),
    { amount: null },
  )
})
test('safe arithmetic distinguishes unknown, zero, negative and incomplete totals', () => {
  assert.equal(safeFunctions.CompleteTotal({ values: [0, -4, 8] }), 4)
  assert.equal(safeFunctions.CompleteTotal({ values: [null, 8] }), null)
  assert.deepEqual(safeFunctions.KnownSubtotal({ values: [0, null, 8] }), {
    amount: 8,
    known: 2,
    total: 3,
  })
  assert.equal(safeFunctions.SafeDivide({ numerator: 5, denominator: 0 }), null)
  assert.equal(safeFunctions.MoneyDelta({ left: 0, right: 3 }), -3)
})
test('validator accepts curated program and rejects transitive nullable arithmetic and unsafe division', () => {
  const ok = validateArtifact(
    artifact(
      'root = Col([label])\n$amount = null\nlabel = Text(@CompleteTotal([$amount, 12]) + " total")',
    ),
  )
  assert.deepEqual(ok.diagnostics, [])
  for (const expression of ['$amount * 2', 'intermediate * 2', '12 / $amount']) {
    const r = validateArtifact(
      artifact(
        `root = Col([label])\n$amount = null\nintermediate = $amount\nlabel = Text(${expression})`,
      ),
    )
    assert.ok(r.diagnostics.some((e) => e.code === 'UNSAFE_ARITHMETIC'))
  }
})
test('capabilities and dependencies fail closed', () => {
  for (const source of [
    'root = HtmlView("<script/>")',
    'root = Text(@ToAssistant("x"))',
    'root = Text(@Range(100000000))',
    'root = Col([a])\na = b\nb = a',
  ]) {
    assert.ok(compileProgram(source).diagnostics.length)
  }
})
test('small output expensive nested mapping is rejected before evaluation', () => {
  const list = '[' + Array(100).fill('1').join(',') + ']'
  const r = compileProgram(
    `root = Text(@Count(@Each(${list}, "a", @Each(${list}, "b", @Each(${list}, "c", 1)))))`,
  )
  assert.ok(r.diagnostics.some((e) => e.code === 'WORK_LIMIT'))
})
test('every state event is bounded and floods reject', () => {
  const compiled = compileProgram('root = Text("ok")', {
    stateSchema: {
      fields: [
        {
          id: 'rows',
          type: 'array',
          nullable: false,
          initial: [],
          maxItems: 2,
          items: { type: 'number', nullable: false },
        },
      ],
    },
  })
  const g = createRuntimeGuard(compiled, { now: () => 100 })
  assert.equal(g.event({ $rows: [1, 2] }).ok, true)
  assert.equal(g.event({ $rows: [1, 2, 3] }).ok, false)
  for (let i = 0; i < 28; i++) {
    g.event({})
  }
  assert.equal(g.event({}).diagnostics[0].code, 'EVENT_RATE')
})
test('patch preserves stable statement identifiers', () => {
  assert.equal(
    mergeStatementEdits('root = Col([a])\na = Text("a")', [
      { statementId: 'a', source: 'a = Text("b")' },
    ]),
    'root = Col([a])\na = Text("b")',
  )
  assert.throws(() =>
    mergeStatementEdits('root = Col([])', [{ statementId: 'x', source: 'y = Text("bad")' }]),
  )
})
test('author contract uses deployed registry', () => {
  const p = getAuthorPackage(['controls'])
  assert.equal(p.runtime, RUNTIME)
  assert.ok(p.schema.properties.MoneyField)
  assert.equal(p.schema.properties.HtmlView, undefined)
})
test('state writes cannot invalidate precomputed bounds', () => {
  const stateSchema = {
    fields: [
      {
        id: 'rows',
        type: 'array',
        nullable: false,
        maxItems: 2,
        items: { type: 'number', nullable: false },
        initial: [1, 2],
      },
      { id: 'n', type: 'number', nullable: false, initial: 0 },
    ],
  }
  for (const change of ['@Set($rows,@Append($rows,3))', '@Set($rows,[1,2,3])', '@Set($n,[1,2])']) {
    assert.ok(
      compileProgram(`root = Col([b])\n$rows = [1,2]\n$n = 0\nb = Button("Change",${change})`, {
        stateSchema,
      }).diagnostics.some((d) => d.code.startsWith('STATE_WRITE')),
    )
  }
  assert.deepEqual(
    compileProgram('root = Button("Increase",@Set($n,$n + 1))\n$n = 0', {
      stateSchema: { fields: [stateSchema.fields[1]] },
    }).diagnostics,
    [],
  )
})
test('conditional collections retain their largest bound', () => {
  const rows = { id: 'rows', type: 'array', maxItems: 1000, nullable: false, initial: [] }
  const r = compileProgram(
    'root = Text(@Count(@Each(true ? $rows : [], "a", @Each($rows,"b",a))))\n$rows = []',
    { stateSchema: { fields: [rows] } },
  )
  assert.ok(r.diagnostics.some((d) => d.code === 'WORK_LIMIT'))
})
test('unit propagation through mapped lists rejects mixed currencies', () => {
  const fields = ['USD', 'EUR'].map((id) => ({
    id,
    type: 'array',
    maxItems: 10,
    unit: id,
    nullable: false,
    initial: [],
  }))
  const result = compileProgram(
    'root = Text(@CompleteTotal(@Concat(usd,eur)))\n$USD = []\n$EUR = []\nusd = @Each($USD,"r",r.amount)\neur = @Each($EUR,"r",r.amount)',
    { stateSchema: { fields } },
  )
  // Unit provenance is retained through intermediate list operations.
  assert.ok(result.diagnostics.some((d) => d.code === 'UNIT_MISMATCH'))
})
test('undeclared resource references and implicit assistant buttons are rejected', () => {
  for (const program of [
    'root = HostAction("missing","Do")',
    'root = AssetImage("missing","Photo")',
    'root = Button("Ask")',
  ]) {
    assert.ok(validateArtifact(artifact(program)).diagnostics.length)
  }
})
test('explicit saved null, zero and false survive runtime validation', () => {
  const compiled = compileProgram('root = Text("ok")', { stateSchema: schema })
  for (const value of [null, 0, -4]) {
    assert.equal(createRuntimeGuard(compiled).check({ $amount: value }).ok, true)
  }
  assert.equal(createRuntimeGuard(compiled).check({ $amount: undefined }).ok, false)
})
test('deep operators and malformed input produce diagnostics without overflowing validator', () => {
  assert.ok(
    compileProgram('root = Text(' + Array(100).fill('1').join(' + ') + ')').diagnostics.some(
      (d) => d.code === 'DEPTH_LIMIT',
    ),
  )
  assert.ok(
    validateArtifact(
      artifact('root = ' + 'Col(['.repeat(40) + 'Text("x")' + '])'.repeat(40)),
    ).diagnostics.some((d) => d.code === 'DEPTH_LIMIT'),
  )
})
test('isolated worker validates the same artifact schema and compiler', async () => {
  const { validateArtifactIsolated, closeValidator } =
    await import('../src/experience/engine-worker.js')
  try {
    const result = await validateArtifactIsolated(
      artifact('root = Col([Text("Valid")])\n$amount = null'),
    )
    assert.deepEqual(result.diagnostics, [])
    assert.equal(result.value.format, FORMAT)
  } finally {
    closeValidator()
  }
})
test('nested nullable arrays cannot bypass safe totals and objects cannot coerce to zero', () => {
  for (const [field, expression] of [
    [
      {
        id: 'values',
        type: 'array',
        nullable: false,
        maxItems: 5,
        initial: [],
        items: { type: 'number', nullable: true },
      },
      '@Sum($values)',
    ],
    [{ id: 'values', type: 'object', nullable: false, initial: {}, properties: {} }, '$values * 2'],
  ]) {
    const compiled = compileProgram(`root = Text(${expression})`, {
      stateSchema: { fields: [field] },
    })
    assert.ok(
      compiled.diagnostics.some((d) => ['UNSAFE_COERCION', 'UNSAFE_ARITHMETIC'].includes(d.code)),
    )
  }
})
test('list element selectors cannot hide nested collection work', () => {
  const fields = [
    {
      id: 'nested',
      type: 'array',
      maxItems: 1000,
      nullable: false,
      initial: [],
      items: {
        type: 'array',
        maxItems: 1000,
        nullable: false,
        items: { type: 'number', nullable: false },
      },
    },
  ]
  const result = compileProgram(
    'root = Text(@Count(@Each(@First($nested),"a",@Each(@Last($nested),"b",1))))\n$nested = []',
    { stateSchema: { fields } },
  )
  assert.ok(result.diagnostics.some((d) => d.code === 'WORK_LIMIT'))
})
test('worker terminates over-budget hostile input, rejects queue floods and restarts', async () => {
  const { createIsolatedValidator } = await import('../src/experience/engine-worker.js')
  const isolated = createIsolatedValidator({ maxPending: 1 })
  const valid = artifact('root = Text("Recovered")\n$amount = null')
  try {
    const startup = isolated.validate(valid)
    await assert.rejects(isolated.validate(valid), (e) => e.code === 'VALIDATION_BUSY')
    assert.deepEqual((await startup).diagnostics, [])
    const hostile = artifact('root = Text(' + Array(50000).fill('1').join('+') + ')')
    await assert.rejects(
      isolated.validate(hostile, { timeoutMs: 1 }),
      (e) => e.code === 'VALIDATION_TIMEOUT' && e.retryable,
    )
    assert.deepEqual((await isolated.validate(valid)).diagnostics, [])
  } finally {
    isolated.close()
  }
})
test('safe products and ratios support quantity times unit price without mixing currency sums', () => {
  const fields = [
    { id: 'quantity', type: 'number', nullable: false, initial: 2, unit: 'items' },
    { id: 'price', type: 'number', nullable: true, initial: null, unit: 'USD per item' },
    { id: 'shipping', type: 'number', nullable: false, initial: 5, unit: 'USD' },
  ]
  const result = compileProgram(
    'root = Text(@CompleteTotal([cost,$shipping]) + " total")\n$quantity = 2\n$price = null\n$shipping = 5\ncost = @SafeMultiply($quantity,$price)',
    { stateSchema: { fields } },
  )
  assert.deepEqual(result.diagnostics, [])
  assert.equal(safeFunctions.SafeMultiply({ left: 2, right: 12.5 }), 25)
  assert.equal(safeFunctions.SafeMultiply({ left: 2, right: null }), null)
  assert.equal(safeFunctions.SafeDivide({ numerator: 25, denominator: 2 }), 12.5)
})
test('control bindings cannot change statically numeric state into strings or undeclared null', () => {
  const fields = [{ id: 'n', type: 'number', nullable: false, initial: 12 }]
  for (const control of [
    'Input($n,"Number","text")',
    'Input($n,"Number","number")',
    'NullableField($n,"Number")',
  ]) {
    assert.ok(
      compileProgram('root = ' + control + '\n$n = 12', {
        stateSchema: { fields },
      }).diagnostics.some((d) => d.code.startsWith('BINDING_')),
    )
  }
  assert.deepEqual(
    compileProgram('root = NullableField($n,"Number")\n$n = 12', {
      stateSchema: { fields: [{ ...fields[0], nullable: true }] },
    }).diagnostics,
    [],
  )
})

test('string-only conditional visit summaries concatenate through nested branches and references', () => {
  const fields = [
    { id: 'choice', type: 'string', nullable: false, initial: 'none' },
    { id: 'booking', type: 'string', nullable: false, initial: '' },
  ]
  const summary =
    '($choice == "none" ? "未选窗口 · 下一步先核实进入" : $choice == "a7" ? "Avery · 12月7日下午 · 意向，待双方核实" : $choice == "a9" ? "Avery · 12月9日上午 · 意向，先安排接待" : "Blake · 12月10日 · 意向，先核实时段") + ($booking == "" ? " · 预约未确认" : " · 回复：" + $booking)'
  const result = compileProgram(
    `root = Text(summary)\n$choice = "none"\n$booking = ""\nsummary = ${summary}`,
    { stateSchema: { fields } },
  )
  assert.deepEqual(result.diagnostics, [])
  const expression = result.statements.find((s) => s.id === 'summary').ast
  for (const [choice, booking, expected] of [
    ['none', '', '未选窗口 · 下一步先核实进入 · 预约未确认'],
    ['a7', '已确认', 'Avery · 12月7日下午 · 意向，待双方核实 · 回复：已确认'],
    ['a9', '', 'Avery · 12月9日上午 · 意向，先安排接待 · 预约未确认'],
    ['b10', '待回复', 'Blake · 12月10日 · 意向，先核实时段 · 回复：待回复'],
  ]) {
    assert.equal(
      evaluate(expression, { getState: (name) => ({ $choice: choice, $booking: booking })[name] }),
      expected,
    )
  }
  const aliases = compileProgram(
    'root = Text(left + right)\nleft = true ? first : second\nright = false ? second : first\nfirst = "a"\nsecond = "b"',
  )
  assert.deepEqual(aliases.diagnostics, [])
})
test('conditional string inference rejects nullable, numeric and unknown result branches', () => {
  const fields = [
    { id: 'amount', type: 'number', nullable: true, initial: null, unit: 'USD' },
    { id: 'price', type: 'number', nullable: false, initial: 12, unit: 'USD' },
    { id: 'note', type: 'string', nullable: true, initial: null },
    { id: 'record', type: 'object', nullable: false, initial: {}, properties: {} },
  ]
  for (const branch of [
    'null',
    '12',
    '$amount',
    '$price',
    '$note',
    '$record.missing',
    '(false ? "nested" : $amount)',
  ]) {
    for (const conditional of [`true ? "label" : ${branch}`, `false ? ${branch} : "label"`]) {
      const result = compileProgram(`root = Text((${conditional}) + (${conditional}))`, {
        stateSchema: { fields },
      })
      assert.ok(
        result.diagnostics.some((d) => d.code === 'UNSAFE_ARITHMETIC'),
        conditional,
      )
    }
  }
  const predicateOnly = compileProgram('root = Text(("predicate" ? 1 : 2) + (true ? 3 : 4))')
  assert.ok(predicateOnly.diagnostics.some((d) => d.code === 'UNSAFE_ARITHMETIC'))
  const arithmetic = compileProgram('root = Text((true ? "a" : "b") * 2)')
  assert.ok(arithmetic.diagnostics.some((d) => d.code === 'UNSAFE_ARITHMETIC'))
})
test('string conditional inference retains conservative predicate work accounting', () => {
  const fields = [{ id: 'rows', type: 'array', maxItems: 1000, nullable: false, initial: [] }]
  const result = compileProgram(
    'root = Text((@Count(@Each($rows,"a",@Each($rows,"b",1))) > 0 ? "present" : "empty") + (true ? "a" : "b"))',
    { stateSchema: { fields } },
  )
  assert.ok(result.diagnostics.some((d) => d.code === 'WORK_LIMIT'))
})

test('guarded MoneyField supports required numbers without accepting a persisted null', () => {
  const stateSchema = { fields: [{ id: 'n', type: 'number', nullable: false, initial: 12 }] }
  const compiled = compileProgram('root = MoneyField($n,"Required amount","USD")\n$n = 12', {
    stateSchema,
  })
  assert.deepEqual(compiled.diagnostics, [])
  assert.equal(createRuntimeGuard(compiled).check({ n: null }).ok, false)
  assert.equal(createRuntimeGuard(compiled).check({ n: 0 }).ok, true)
})
