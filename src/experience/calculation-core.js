import { calculationInputError } from './calculation-input.js'
import { newVariant, newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core'
import RELEASE_SYNC from '@jitl/quickjs-wasmfile-release-sync'
import {
  CALC_RUNTIME,
  CALC_LIMITS,
  calculationSchema,
  calculationsSchema,
} from './calculation-contract.js'
export * from './calculation-contract.js'
export class CalculationError extends Error {
  constructor(code, message, calculationId) {
    super(message)
    this.name = 'CalculationError'
    this.code = code
    this.calculationId = calculationId
    this.path = ['calculations', calculationId ?? '']
    this.retryable = false
  }
}
const fail = (code, message, id) => {
  throw new CalculationError(code, message, id)
}
const bytes = (s) => new TextEncoder().encode(s).length
let modulePromise
// Browser worker: initializeCalculations({wasmLocation: importedWasmUrl}). URL must be same-origin.
export function initializeCalculations(options = {}) {
  if (
    options.wasmLocation &&
    typeof location !== 'undefined' &&
    new URL(options.wasmLocation, location.href).origin !== location.origin
  ) {
    fail('CALCULATION_RUNTIME', 'WASM must be same-origin')
  }
  return (modulePromise ??= newQuickJSWASMModuleFromVariant(newVariant(RELEASE_SYNC, options)))
}
export const getCalculationModule = initializeCalculations
function strictJSON(value, { limit = CALC_LIMITS.outputBytes, maxString = 10000 } = {}) {
  let nodes = 0
  const seen = new Set()
  function walk(v, d) {
    if (++nodes > CALC_LIMITS.nodes || d > CALC_LIMITS.depth) {
      throw Error('JSON complexity exceeds limit')
    }
    if (v === null || typeof v === 'boolean') {
      return v
    }
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) {
        throw Error('Expected finite number')
      }
      return v
    }
    if (typeof v === 'string') {
      if (v.length > maxString) {
        throw Error('String exceeds limit')
      }
      return v
    }
    if (typeof v !== 'object') {
      throw Error('Expected JSON value')
    }
    if (seen.has(v)) {
      throw Error('Cyclic JSON')
    }
    seen.add(v)
    const arr = Array.isArray(v)
    if (
      Object.getPrototypeOf(v) !== (arr ? Array.prototype : Object.prototype) &&
      Object.getPrototypeOf(v) !== null
    ) {
      throw Error('Unsupported prototype')
    }
    if (arr && v.length > CALC_LIMITS.collection) {
      throw Error('Array exceeds limit')
    }
    const out = arr ? [] : {}
    const keys = Reflect.ownKeys(v)
    for (const k of keys) {
      if (arr && k === 'length') {
        continue
      }
      if (
        typeof k !== 'string' ||
        ['__proto__', 'prototype', 'constructor', 'toJSON'].includes(k)
      ) {
        throw Error('Unsupported property')
      }
      const p = Object.getOwnPropertyDescriptor(v, k)
      if (!p || !('value' in p) || !p.enumerable) {
        throw Error('Accessors/nonenumerable properties unsupported')
      }
      if (arr && !/^(0|[1-9]\d*)$/.test(k)) {
        throw Error('Unsupported array property')
      }
      out[k] = walk(p.value, d + 1)
    }
    if (arr && keys.length !== v.length + 1) {
      throw Error('Sparse arrays unsupported')
    }
    seen.delete(v)
    return out
  }
  const copy = walk(value, 0)
  const json = JSON.stringify(copy)
  if (bytes(json) > limit) {
    throw Error('JSON byte limit exceeded')
  }
  return { copy, json }
}
function checkShape(s, v, d = 0) {
  if (d > 16) {
    throw Error('Output schema exceeds depth')
  }
  if (v === null) {
    if (s.nullable) {
      return
    }
    throw Error('Unexpected null')
  }
  if (s.type === 'array') {
    if (!Array.isArray(v) || v.length > s.maxItems) {
      throw Error('Expected bounded array')
    }
    for (const x of v) {
      checkShape(s.items, x, d + 1)
    }
    return
  }
  if (s.type === 'object') {
    if (
      !v ||
      typeof v !== 'object' ||
      Array.isArray(v) ||
      Object.keys(v).length !== Object.keys(s.properties).length
    ) {
      throw Error('Object shape mismatch')
    }
    for (const [k, f] of Object.entries(s.properties)) {
      if (!Object.hasOwn(v, k)) {
        throw Error('Missing output property')
      }
      checkShape(f, v[k], d + 1)
    }
    return
  }
  const ok =
    s.type === 'number'
      ? typeof v === 'number'
      : s.type === 'boolean'
        ? typeof v === 'boolean'
        : s.type === 'enum'
          ? s.values.includes(v)
          : s.type === 'date'
            ? typeof v === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(v) &&
              !Number.isNaN(Date.parse(v)) &&
              new Date(v).toISOString().slice(0, 10) === v
            : typeof v === 'string'
  if (!ok) {
    throw Error('Output type mismatch')
  }
}
function specCheck(spec) {
  try {
    strictJSON(spec, { limit: 131072, maxString: CALC_LIMITS.sourceBytes })
    return calculationSchema.parse(spec)
  } catch {
    fail('CALCULATION_SPEC', 'Invalid calculation specification', spec?.id)
  }
}
function selectedInput(spec, input) {
  const out = {}
  for (const id of spec.inputs) {
    if (!Object.hasOwn(input, id)) {
      fail('CALCULATION_INPUT', 'Missing input ' + id, spec.id)
    }
    out[id] = input[id]
  }
  try {
    return strictJSON(out, { limit: CALC_LIMITS.inputBytes })
  } catch (e) {
    fail('CALCULATION_INPUT', e.message, spec.id)
  }
}
// Captures trusted serializer intrinsics before author code runs. No host object enters the VM.
const bootstrap = `(()=>{const own=Reflect.ownKeys,desc=Object.getOwnPropertyDescriptor,proto=Object.getPrototypeOf,isArray=Array.isArray,finite=Number.isFinite,stringify=JSON.stringify,parse=JSON.parse,ap=Array.prototype,op=Object.prototype,Set0=Set;const has=Function.prototype.call.bind(Set.prototype.has),add=Function.prototype.call.bind(Set.prototype.add),del=Function.prototype.call.bind(Set.prototype.delete);delete globalThis.Date;delete Math.random;delete globalThis.Proxy;delete globalThis.WeakRef;delete globalThis.FinalizationRegistry;const serialize=(value)=>{let nodes=0;const seen=new Set0();function walk(v,d){if(++nodes>10000||d>16)throw Error('JSON complexity exceeds limit');if(v===null||typeof v==='boolean')return v;if(typeof v==='number'){if(!finite(v))throw Error('Nonfinite output');return v;}if(typeof v==='string'){if(v.length>10000)throw Error('String exceeds limit');return v;}if(typeof v!=='object')throw Error('Non JSON output');if(has(seen,v))throw Error('Cyclic output');add(seen,v);const arr=isArray(v);if(proto(v)!==(arr?ap:op)&&proto(v)!==null)throw Error('Unsupported prototype');if(arr&&v.length>1000)throw Error('Array exceeds limit');const out=arr?[]:Object.create(null),keys=own(v);for(let i=0;i<keys.length;i++){const k=keys[i];if(arr&&k==='length')continue;if(typeof k!=='string'||k==='__proto__'||k==='prototype'||k==='constructor'||k==='toJSON')throw Error('Unsupported property');const p=desc(v,k);if(!p||!('value'in p)||!p.enumerable)throw Error('Accessors unsupported');if(arr&&(!/^(0|[1-9][0-9]*)$/.test(k)||Number(k)>=v.length))throw Error('Array property');out[k]=walk(p.value,d+1);}if(arr&&keys.length!==v.length+1)throw Error('Sparse array');del(seen,v);return out;}const copy=walk(value,0);return stringify(copy);};const locked=new Set0();function lock(v){if(v===null||(typeof v!=='object'&&typeof v!=='function')||has(locked,v))return;add(locked,v);for(const k of own(v)){const p=desc(v,k);if(p&&'value'in p)lock(p.value);}Object.freeze(v);}lock(globalThis);return (source,input)=>serialize((0,eval)('('+source+')')(parse(input)));})()`
export async function executeCalculation(spec, input, options = {}) {
  spec = specCheck(spec)
  if (bytes(spec.source) > CALC_LIMITS.sourceBytes) {
    fail('CALCULATION_SPEC', 'Source byte limit exceeded', spec.id)
  }
  const selected = selectedInput(spec, input)
  const Q = await getCalculationModule()
  const rt = Q.newRuntime()
  rt.setMemoryLimit(CALC_LIMITS.memoryBytes)
  rt.setMaxStackSize(CALC_LIMITS.stackBytes)
  const deadline =
    performance.now() +
    Math.min(options.deadlineMs ?? CALC_LIMITS.deadlineMs, CALC_LIMITS.deadlineMs)
  let interrupts = 0
  rt.setInterruptHandler(
    () => ++interrupts > CALC_LIMITS.interrupts || performance.now() > deadline,
  )
  const vm = rt.newContext()
  let fn
  let a
  let b
  let result
  try {
    const boot = vm.evalCode(bootstrap)
    if (boot.error) {
      boot.error.dispose()
      fail('CALCULATION_RUNTIME', 'Calculation initialization failed', spec.id)
    }
    fn = boot.value
    a = vm.newString(spec.source)
    b = vm.newString(selected.json)
    result = vm.callFunction(fn, vm.undefined, a, b)
    if (result.error) {
      const error = vm.dump(result.error)
      const message = String(error?.message ?? 'Calculation failed').slice(0, 300)
      fail(
        message.includes('interrupted')
          ? 'CALCULATION_BUDGET'
          : message.includes('memory')
            ? 'CALCULATION_MEMORY'
            : 'CALCULATION_EXECUTION',
        message,
        spec.id,
      )
    }
    const json = vm.getString(result.value)
    if (bytes(json) > CALC_LIMITS.outputBytes) {
      fail('CALCULATION_OUTPUT', 'Output byte limit exceeded', spec.id)
    }
    let value
    try {
      value = strictJSON(JSON.parse(json)).copy
      checkShape(spec.output, value)
    } catch (e) {
      fail('CALCULATION_OUTPUT', e.message, spec.id)
    }
    return value
  } catch (e) {
    if (e instanceof CalculationError) {
      throw e
    }
    fail('CALCULATION_EXECUTION', 'Calculation failed', spec.id)
  } finally {
    result?.dispose()
    b?.dispose()
    a?.dispose()
    fn?.dispose()
    vm.dispose()
    rt.dispose()
  }
}
export function calculationFingerprint(artifact, state) {
  const specs = artifact.calculations ?? []
  const data = specs.map((s) => ({
    id: s.id,
    source: s.source,
    output: s.output,
    input: selectedInput(s, state).copy,
  }))
  const canonical = (v) =>
    v && typeof v === 'object'
      ? Array.isArray(v)
        ? v.map(canonical)
        : Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, canonical(v[k])]),
          )
      : v
  return JSON.stringify([
    CALC_RUNTIME,
    artifact.revisionId ?? null,
    canonical(data),
    canonical(artifact.stateSchema ?? null),
  ])
}
export async function executeCalculations(artifact, state) {
  let specs
  try {
    strictJSON(artifact.calculations ?? [], { limit: 1048576, maxString: CALC_LIMITS.sourceBytes })
    specs = calculationsSchema.parse(artifact.calculations ?? [])
  } catch {
    fail('CALCULATION_SPEC', 'Invalid calculations')
  }
  const inputError = calculationInputError({ ...artifact, calculations: specs }, state)
  if (inputError) {
    throw Object.assign(
      new CalculationError(inputError.code, inputError.message, inputError.calculationId),
      inputError,
    )
  }
  await getCalculationModule()
  const deadline = performance.now() + CALC_LIMITS.totalMs
  const values = {}
  for (const spec of specs) {
    const remaining = deadline - performance.now()
    if (remaining <= 0) {
      fail('CALCULATION_BUDGET', 'Total calculation budget exceeded', spec.id)
    }
    values['derived_' + spec.id] = await executeCalculation(spec, state, { deadlineMs: remaining })
  }
  return { values, fingerprint: calculationFingerprint(artifact, state) }
}
