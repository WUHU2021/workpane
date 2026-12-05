import test from 'node:test'
import assert from 'node:assert/strict'
import { calculationModelKey } from '../src/experience/calculation-input.js'
import {
  createCalculationClient,
  calculationRequest,
  calculationView,
} from '../web/experience-calculations.js'
const request = (n) => ({ key: String(n), calculations: [], state: { n } })
function fixture() {
  const timers = new Map()
  const workers = []
  let tick = 0
  class FakeWorker {
    constructor() {
      this.sent = []
      workers.push(this)
    }
    postMessage(m) {
      this.sent.push(m)
    }
    terminate() {
      this.terminated = true
    }
    emit(data) {
      this.onmessage?.({ data })
    }
  }
  const c = createCalculationClient({
    WorkerClass: FakeWorker,
    setTimer: (fn, ms) => {
      const id = ++tick
      timers.set(id, { fn, ms })
      return id
    },
    clearTimer: (id) => timers.delete(id),
  })
  return {
    c,
    workers,
    timers,
    fire() {
      const [id, t] = timers.entries().next().value
      timers.delete(id)
      t.fn()
    },
  }
}
test('startup gate, one active and only latest pending at playback frequency', () => {
  const f = fixture()
  const out = []
  f.c.request(request(0), (x) => out.push(x))
  const w = f.workers[0]
  assert.equal(w.sent.length, 0)
  assert.equal([...f.timers.values()][0].ms, 10000)
  w.emit({ type: 'ready' })
  assert.equal(w.sent.length, 1)
  assert.equal([...f.timers.values()][0].ms, 500)
  for (let n = 1; n <= 100; n++) {
    f.c.request(request(n), (x) => out.push(x))
  }
  assert.equal(w.sent.length, 1)
  w.emit({ type: 'result', id: 1, values: { n: 0 } })
  assert.equal(out.length, 0)
  assert.equal(w.sent.length, 2)
  assert.equal(w.sent[1].state.n, 100)
  w.emit({ type: 'result', id: 101, values: { n: 100 } })
  assert.deepEqual(out, [{ values: { n: 100 } }])
  assert.equal(f.timers.size, 0)
  f.c.close()
})
test('duplicate ready cannot cancel outer timeout and worker retries after error', () => {
  const f = fixture()
  const out = []
  f.c.request(request(1), (x) => out.push(x))
  const w = f.workers[0]
  w.emit({ type: 'ready' })
  w.emit({ type: 'ready' })
  assert.equal(f.timers.size, 1)
  f.fire()
  assert.equal(out[0].error.code, 'CALCULATION_TIMEOUT')
  assert.equal(w.terminated, true)
  f.c.request(request(2), (x) => out.push(x))
  const next = f.workers[1]
  next.emit({ type: 'ready' })
  next.emit({ type: 'result', id: 2, values: { n: 2 } })
  assert.deepEqual(out[1], { values: { n: 2 } })
  f.c.close()
})
test('late terminated-worker events cannot contaminate replacement generation', () => {
  const f = fixture()
  const out = []
  f.c.request(request(1), (x) => out.push(x))
  const w = f.workers[0]
  const late = w.onmessage
  const lateError = w.onerror
  w.emit({ type: 'ready' })
  f.c.request(request(2), (x) => out.push(x))
  f.fire()
  assert.equal(out.length, 0)
  assert.equal(f.workers.length, 2)
  late({ data: { type: 'ready' } })
  lateError()
  assert.equal(f.workers[1].sent.length, 0)
  f.workers[1].emit({ type: 'ready' })
  late({ data: { type: 'result', id: 1, values: { bad: true } } })
  f.workers[1].emit({ type: 'result', id: 2, values: { n: 2 } })
  assert.deepEqual(out, [{ values: { n: 2 } }])
  f.c.close()
})
test('startup failure and unmount terminate timers and suppress callbacks', () => {
  const f = fixture()
  const out = []
  f.c.request(request(1), (x) => out.push(x))
  f.fire()
  assert.equal(out[0].error.code, 'CALCULATION_START_TIMEOUT')
  f.c.request(request(2), (x) => out.push(x))
  const w = f.workers[1]
  const late = w.onmessage
  f.c.close()
  assert.equal(f.timers.size, 0)
  assert.equal(w.terminated, true)
  late({ data: { type: 'ready' } })
  f.c.request(request(3), (x) => out.push(x))
  assert.equal(out.length, 1)
  assert.equal(f.workers.length, 2)
})
test('construction failure is normalized', () => {
  class Broken {
    constructor() {
      throw Error('no')
    }
  }
  const c = createCalculationClient({ WorkerClass: Broken })
  const out = []
  c.request(request(1), (x) => out.push(x))
  assert.equal(out[0].error.code, 'CALCULATION_RUNTIME')
  c.close()
})
test('state projection keeps input-independent cache keys and hides previous model', () => {
  const a = {
    calculations: [
      { id: 'x', source: '({n})=>n', inputs: ['n'], output: { type: 'number', nullable: false } },
    ],
  }
  const r = calculationRequest(a, { n: 1, unused: 1 })
  assert.equal(r.key, calculationRequest(a, { n: 1, unused: 2 }).key)
  const good = { key: r.key, modelKey: calculationModelKey(r), values: { derived_x: 1 } }
  assert.equal(calculationView(r, good, null).status, 'ready')
  const next = calculationRequest(a, { n: 2 })
  assert.deepEqual(calculationView(next, good, good), {
    status: 'pending',
    values: good.values,
    error: null,
  })
  const error = { key: next.key, modelKey: good.modelKey, error: { code: 'TEST' } }
  assert.equal(calculationView(next, error, good).values, good.values)
  assert.equal(calculationView(next, error, good).status, 'error')
  const changed = calculationRequest(
    { ...a, calculations: [{ ...a.calculations[0], source: '({n})=>n*2' }] },
    { n: 2 },
  )
  assert.equal(calculationView(changed, good, good).values, null)
})
test('postMessage and startup failure envelopes normalize without leaking worker data', () => {
  const f = fixture()
  const out = []
  f.c.request(request(1), (x) => out.push(x))
  const w = f.workers[0]
  w.postMessage = () => {
    throw Error('clone')
  }
  w.emit({ type: 'ready' })
  assert.equal(out[0].error.code, 'CALCULATION_RUNTIME')
  f.c.request(request(2), (x) => out.push(x))
  f.workers[1].emit({
    type: 'failure',
    code: 'CALCULATION_RUNTIME',
    message: 'startup failed',
    fingerprint: 'private input',
  })
  assert.deepEqual(out[1], { error: { code: 'CALCULATION_RUNTIME', message: 'startup failed' } })
  f.c.close()
})
test('schema and local invalid drafts gate requests, without poisoning nullable or unrelated inputs', () => {
  const a = {
    stateSchema: {
      version: 1,
      fields: [
        { id: 'n', type: 'number', nullable: false },
        { id: 'other', type: 'string', nullable: false },
      ],
    },
    calculations: [
      {
        id: 'x',
        inputs: ['n'],
        source: '({n})=>n-12',
        output: { type: 'number', nullable: false },
      },
    ],
  }
  const valid = calculationRequest(a, { n: 0, other: '' })
  const good = { key: valid.key, modelKey: calculationModelKey(valid), values: { derived_x: -12 } }
  assert.equal(valid.error, null)
  assert.equal(calculationRequest(a, { n: 0 }, ['other']).error, null)
  assert.equal(calculationRequest(a, { n: 0 }, ['other']).key, calculationRequest(a, { n: 0 }).key)
  const draft = calculationRequest(a, { n: 0 }, ['n'])
  assert.equal(draft.error.code, 'CALCULATION_INPUT')
  assert.equal(calculationView(draft, good, good).status, 'blocked')
  assert.equal(calculationView(draft, good, good).error.inputId, 'n')
  const f = fixture()
  const out = []
  f.c.request(valid, (x) => out.push(x))
  const old = f.workers[0]
  const late = old.onmessage
  old.emit({ type: 'ready' })
  f.c.request(draft, (x) => out.push(x))
  assert.equal(old.terminated, true)
  assert.equal(out[0].error.code, 'CALCULATION_INPUT')
  late({ data: { type: 'result', id: 1, values: { derived_x: 123 } } })
  assert.equal(out.length, 1)
  f.c.request(valid, (x) => out.push(x))
  f.workers[1].emit({ type: 'ready' })
  assert.deepEqual(f.workers[1].sent[0].stateSchema.fields, [a.stateSchema.fields[0]])
  f.workers[1].emit({ type: 'result', id: 2, values: { derived_x: -12 } })
  assert.equal(out[1].values.derived_x, -12)
  f.c.close()
  const nullable = structuredClone(a)
  nullable.stateSchema.fields[0].nullable = true
  assert.equal(calculationRequest(nullable, { n: null }).error, null)
  assert.notEqual(
    calculationModelKey(valid),
    calculationModelKey(calculationRequest(nullable, { n: 0 })),
  )
})
