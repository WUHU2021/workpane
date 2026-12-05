import { localizeError, t } from './i18n.js'
import { calculationInputError, calculationModelKey } from '../src/experience/calculation-input.js'
import { useEffect, useRef, useState } from 'react'
const EMPTY = Object.freeze({ status: 'ready', values: Object.freeze({}) })

export function calculationRequest(artifact, state, invalidInputs = []) {
  const calculations = artifact.calculations || []
  const inputs = {}
  for (const id of new Set(calculations.flatMap((c) => c.inputs))) {
    inputs[id] = state[id]
  }
  const stateSchema = artifact.stateSchema
    ? {
        version: artifact.stateSchema.version,
        fields: artifact.stateSchema.fields.filter((f) => Object.hasOwn(inputs, f.id)),
      }
    : undefined
  const blockedInputs = [...new Set(invalidInputs.filter((id) => Object.hasOwn(inputs, id)))].sort()
  const error = calculationInputError({ calculations, stateSchema }, inputs, blockedInputs)
  return {
    key: JSON.stringify([calculations, inputs, stateSchema, blockedInputs]),
    calculations,
    state: inputs,
    stateSchema,
    error,
  }
}

// One active job and one replaceable pending request. Old generations are never
// adopted. A stuck VM is terminated outside its own event loop, not on the UI.
export function createCalculationClient({
  WorkerClass,
  startupMs = 10000,
  executionMs = 500,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let worker
  let ready = false
  let running = null
  let pending = null
  let timer
  let closed = false
  let sequence = 0
  const terminate = () => {
    clearTimer(timer)
    const old = worker
    worker = undefined
    ready = false
    running = null
    if (old) {
      old.onmessage = null
      old.onerror = null
      old.terminate()
    }
  }
  const reject = (error) => {
    // A failing superseded computation says nothing about the newest inputs.
    const retry = running && pending
    const current = pending || running
    if (!retry) {
      pending = null
    }
    terminate()
    if (retry) {
      pump()
    } else {
      current?.finish({ error })
    }
  }
  const pump = () => {
    if (closed || running || !pending) {
      return
    }
    if (!worker) {
      let instance
      // Keep the production constructor literal so Vite bundles the worker and its WASM.
      try {
        instance = WorkerClass
          ? new WorkerClass(new URL('./experience-calculation-worker.js', import.meta.url), {
              type: 'module',
            })
          : new Worker(new URL('./experience-calculation-worker.js', import.meta.url), {
              type: 'module',
            })
      } catch {
        reject({
          code: 'CALCULATION_RUNTIME',
          message: t('experience-calculations.calculating-operating-environments-not-available'),
        })
        return
      }
      worker = instance
      timer = setTimer(() => {
        if (worker === instance) {
          reject({
            code: 'CALCULATION_START_TIMEOUT',
            message: t(
              'experience-calculations.calculating-the-operation-environment-load-timeout',
            ),
          })
        }
      }, startupMs)
      instance.onerror = () => {
        if (!closed && worker === instance) {
          reject({
            code: 'CALCULATION_RUNTIME',
            message: t('experience-calculations.calculating-operating-environments-not-available'),
          })
        }
      }
      instance.onmessage = ({ data }) => {
        if (closed || worker !== instance || !data || typeof data !== 'object') {
          return
        }
        if (data.type === 'ready') {
          if (ready) {
            return
          }
          clearTimer(timer)
          ready = true
          pump()
          return
        }
        if (data.type === 'failure') {
          reject({
            code: data.code || 'CALCULATION_RUNTIME',
            message:
              localizeError(data.message) ||
              t('experience-calculations.calculating-operating-environments-not-available'),
          })
          return
        }
        if (data.type !== 'result' || data.id !== running?.id) {
          return
        }
        clearTimer(timer)
        const job = running
        running = null
        if (!pending) {
          job.finish(data.error ? { error: data.error } : { values: data.values })
        }
        pump()
      }
      return
    }
    if (!ready) {
      return
    }
    running = pending
    pending = null
    const instance = worker
    const id = running.id
    timer = setTimer(() => {
      if (worker === instance && running?.id === id) {
        reject({
          code: 'CALCULATION_TIMEOUT',
          message: t('experience-calculations.computes-exceeding-the-running-time-limit-simplify'),
        })
      }
    }, executionMs)
    try {
      worker.postMessage({
        type: 'calculate',
        id,
        calculations: running.request.calculations,
        state: running.request.state,
        stateSchema: running.request.stateSchema,
      })
    } catch {
      reject({
        code: 'CALCULATION_RUNTIME',
        message: t('experience-calculations.compute-request-cannot-be-sent'),
      })
    }
  }
  return {
    request(request, finish) {
      if (closed) {
        return
      }
      if (request.error) {
        pending = null
        terminate()
        finish({ error: request.error })
        return
      }
      pending = { id: ++sequence, request, finish }
      pump()
    },
    close() {
      closed = true
      pending = null
      terminate()
    },
  }
}

// Pure projection also makes the last-good/error/model-change contract testable.
export function calculationView(request, result, lastGood) {
  const modelKey = calculationModelKey(request)
  const good = result?.values && result.modelKey === modelKey ? result : lastGood
  if (request.error) {
    return {
      status: 'blocked',
      values: good?.modelKey === modelKey ? good.values : null,
      error: request.error,
    }
  }
  return {
    status: result?.key === request.key ? (result.error ? 'error' : 'ready') : 'pending',
    values: good?.modelKey === modelKey ? good.values : null,
    error: result?.key === request.key ? result.error : null,
  }
}

export function useCalculations(artifact, state, invalidInputs = []) {
  const request = calculationRequest(artifact, state, invalidInputs)
  const client = useRef(null)
  const [result, setResult] = useState(null)
  const [retryEpoch, setRetryEpoch] = useState(0)
  const lastGood = useRef(null)
  const modelKey = calculationModelKey(request)
  if (result?.values && result.modelKey === modelKey) {
    lastGood.current = result
  }
  useEffect(() => {
    if (!request.calculations.length) {
      client.current?.close()
      client.current = null
      setResult(null)
      return
    }
    client.current ??= createCalculationClient()
    let current = true
    client.current.request(request, (data) => {
      if (current) {
        setResult({ key: request.key, modelKey, ...data })
      }
    })
    return () => {
      current = false
    }
  }, [request.key, retryEpoch])
  useEffect(
    () => () => {
      client.current?.close()
      client.current = null
    },
    [],
  )
  if (!request.calculations.length) {
    return EMPTY
  }
  return {
    ...calculationView(request, result, lastGood.current),
    retry() {
      setResult(null)
      setRetryEpoch((n) => n + 1)
    },
  }
}
