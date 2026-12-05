import test from 'node:test'
import assert from 'node:assert/strict'
import {
  executeCalculation,
  executeCalculations,
  calculationFingerprint,
  CALC_RUNTIME,
} from '../src/experience/calculation-core.js'
const num = { type: 'number', nullable: false }
const bool = { type: 'boolean', nullable: false }
const spec = (source, output = num, inputs = []) => ({ id: 'result', source, output, inputs })
test('FCFS stable tie ordering and deterministic isolated state', async () => {
  const s = spec(
    '({arrivals,durations,servers})=>{const free=Array(servers).fill(0);const waits=arrivals.map((a,i)=>{let s=0;for(let j=1;j<servers;j++)if(free[j]<free[s])s=j;const start=Math.max(a,free[s]);free[s]=start+durations[i];return start-a;});return waits.reduce((a,b)=>a+b,0)/waits.length}',
    num,
    ['arrivals', 'durations', 'servers'],
  )
  const input = {
    arrivals: [0, 0, 1, 2, 2, 3, 4, 4, 6, 7, 8, 8, 10, 11, 12],
    durations: [3, 2, 4, 3, 2, 4, 3, 2, 4, 3, 2, 3, 4, 2, 3],
    servers: 1,
  }
  assert.equal(await executeCalculation(s, input), 15.4)
  input.servers = 2
  assert.equal(await executeCalculation(s, input), 65 / 15)
  assert.equal(await executeCalculation(s, input), 65 / 15)
})
test('general combination enumeration and geometric collision', async () => {
  const s = spec(
    '({quantity,budget})=>{const rows=[];for(let a=0;a<=quantity;a++)for(let b=0;b<=quantity-a;b++){const c=quantity-a-b;const cost=a*780+(a?60:0)+b*690+(b?200:0)+c*920;if(a<=4&&c<=3&&cost<=budget)rows.push(cost)}return rows}',
    { type: 'array', nullable: false, maxItems: 100, items: num },
    ['quantity', 'budget'],
  )
  const result = await executeCalculation(s, { quantity: 5, budget: 4200 })
  assert.ok(result.length > 1)
  assert.ok(result.every((x) => x <= 4200))
  const collision = spec('({a,b})=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y', bool, [
    'a',
    'b',
  ])
  assert.equal(
    await executeCalculation(collision, {
      a: { x: 0, y: 0, w: 2, h: 1 },
      b: { x: 1, y: 0, w: 1, h: 1 },
    }),
    true,
  )
})
test('no host capabilities, clock/random/proxy and hidden extra inputs', async () => {
  const s = spec(
    'i=>[typeof fetch,typeof process,typeof document,typeof setTimeout,typeof Date,typeof Math.random,typeof Proxy,typeof i.secret].every(x=>x==="undefined")',
    bool,
  )
  assert.equal(await executeCalculation(s, { secret: 'unavailable' }), true)
  assert.equal(
    await executeCalculation(
      spec('()=>{globalThis.secret=1;return typeof globalThis.secret==="undefined"}', bool),
      {},
    ),
    true,
  )
})
test('interrupt, allocation and source failures normalize', async () => {
  await assert.rejects(executeCalculation(spec('()=>{while(true){}}'), {}), {
    code: 'CALCULATION_BUDGET',
  })
  await assert.rejects(
    executeCalculation(spec('()=>new ArrayBuffer(32*1024*1024).byteLength'), {}),
    { code: 'CALCULATION_MEMORY' },
  )
  await assert.rejects(executeCalculation(spec('not valid source'), {}), {
    code: 'CALCULATION_EXECUTION',
  })
})
test('strict outputs reject lossy JSON and arbitrary objects', async () => {
  for (const source of [
    '()=>undefined',
    '()=>NaN',
    '()=>Infinity',
    '()=>1n',
    '()=>()=>1',
    '()=>Promise.resolve(1)',
    '()=>({get a(){return 1}})',
    '()=>({toJSON(){return 1}})',
    '()=>{const x={};x.x=x;return x}',
    '()=>new Map()',
    '()=>[,1]',
    '()=>Object.create({x:1})',
    '()=>{const x={};Object.defineProperty(x,"a",{value:1});return x}',
    '()=>[Symbol()]',
  ]) {
    await assert.rejects(executeCalculation(spec(source), {}), (e) =>
      e.code.startsWith('CALCULATION_'),
    )
  }
  await assert.rejects(executeCalculation(spec('()=>"wrong"'), {}), { code: 'CALCULATION_OUTPUT' })
  await assert.rejects(
    executeCalculation(
      spec('()=>[1,2]', { type: 'array', nullable: false, maxItems: 1, items: num }),
      {},
    ),
    { code: 'CALCULATION_OUTPUT' },
  )
})
test('intrinsic mutation cannot corrupt output validation', async () => {
  await assert.rejects(executeCalculation(spec('()=>{Number.isFinite=()=>true;return NaN}'), {}))
  await assert.rejects(
    executeCalculation(spec('()=>{Array.prototype.toJSON=()=>1;return [undefined]}'), {}),
  )
})
test('batch derived values, fingerprint and declared inputs', async () => {
  const a = { calculations: [spec('({n})=>n*2', num, ['n'])] }
  const result = await executeCalculations(a, { n: 3, other: 1 })
  assert.deepEqual(result.values, { derived_result: 6 })
  assert.ok(result.fingerprint.includes(CALC_RUNTIME))
  assert.equal(result.fingerprint, calculationFingerprint(a, { other: 2, n: 3 }))
  assert.notEqual(result.fingerprint, calculationFingerprint(a, { n: 4 }))
  await assert.rejects(executeCalculations(a, {}), { code: 'CALCULATION_INPUT' })
})
test('memory failure leaves next calculation usable and examples preserve unknown', async () => {
  const { calculationExample } = await import('../src/experience/calculation-example.js')
  await assert.rejects(executeCalculation(spec('()=>new ArrayBuffer(32*1024*1024).byteLength'), {}))
  assert.equal(
    (await executeCalculations(calculationExample, { quantity: 4, unitPrice: 780 })).values
      .derived_total,
    3120,
  )
  assert.equal(
    (await executeCalculations(calculationExample, { quantity: 4, unitPrice: null })).values
      .derived_total,
    null,
  )
})

test('declared required inputs are checked before coercing author code can run', async () => {
  const a = {
    stateSchema: { version: 1, fields: [{ id: 'amount', type: 'number', nullable: false }] },
    calculations: [spec('({amount})=>amount-12', num, ['amount'])],
  }
  for (const amount of [null, undefined, '', false, '12', NaN, Infinity]) {
    await assert.rejects(executeCalculations(a, { amount }), {
      code: 'CALCULATION_INPUT',
      inputId: 'amount',
    })
  }
  assert.equal((await executeCalculations(a, { amount: 0 })).values.derived_result, -12)
  await assert.rejects(executeCalculations(a, {}), { code: 'CALCULATION_INPUT' })
  const nullable = structuredClone(a)
  nullable.stateSchema.fields[0].nullable = true
  // Intentional nullable behavior remains the author's responsibility, including
  // coercing code. Runtime must not invent semantic requiredness.
  assert.equal((await executeCalculations(nullable, { amount: null })).values.derived_result, -12)
  assert.notEqual(
    calculationFingerprint(a, { amount: 0 }),
    calculationFingerprint(nullable, { amount: 0 }),
  )
})
test('dependency validation is recursive and ignores unrelated invalid state', async () => {
  const schema = {
    id: 'data',
    type: 'object',
    nullable: false,
    properties: {
      amount: num,
      optional: { ...num, nullable: true },
      flag: bool,
      label: { type: 'string', nullable: false },
    },
  }
  const a = {
    stateSchema: { fields: [schema, { id: 'unused', ...num }] },
    calculations: [spec('({data})=>data.amount', num, ['data'])],
  }
  assert.equal(
    (
      await executeCalculations(a, {
        data: { amount: 0, optional: null, flag: false, label: '' },
        unused: null,
      })
    ).values.derived_result,
    0,
  )
  await assert.rejects(
    executeCalculations(a, { data: { amount: null, optional: null, flag: false, label: '' } }),
    (e) => e.code === 'CALCULATION_INPUT' && e.path.join('.') === 'state.data.amount',
  )
  a.stateSchema.fields[0] = { id: 'data', type: 'array', nullable: false, maxItems: 2, items: num }
  a.calculations[0].source = '({data})=>data.length'
  await assert.rejects(executeCalculations(a, { data: [null] }), { code: 'CALCULATION_INPUT' })
  assert.equal((await executeCalculations(a, { data: [0] })).values.derived_result, 1)
})
