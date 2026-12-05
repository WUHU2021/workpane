// Server-only validation boundary. Untrusted statement parsing, merge and compile
// all execute here; callers consume the returned report without recompiling.
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
const issue = (code, message, retryable = false) => ({
  code,
  message,
  path: ['program'],
  retryable,
})
if (!isMainThread) {
  const { validateArtifact, mergeStatementEdits } = await import('./engine.js')
  const { LIMITS, artifactSchema } = await import('./catalog.js')
  const { executeCalculations } = await import('./calculation-core.js')
  parentPort.postMessage({ ready: true })
  parentPort.on('message', async ({ id, artifact, patch }) => {
    try {
      const candidate = structuredClone(artifact)
      if (patch) {
        if (patch.edits) {
          try {
            candidate.program = mergeStatementEdits(candidate.program, patch.edits)
          } catch (error) {
            parentPort.postMessage({ id, error: issue('STATEMENT_EDIT', error.message) })
            return
          }
        }
        for (const key of [
          'metadata',
          'stateSchema',
          'designBrief',
          'sources',
          'assets',
          'actions',
          'calculations',
        ]) {
          if (patch[key] !== undefined) {
            candidate[key] = patch[key]
          }
        }
      }
      if (
        Buffer.byteLength(candidate.program ?? '') > LIMITS.programBytes ||
        Buffer.byteLength(JSON.stringify(candidate)) > 1048576
      ) {
        parentPort.postMessage({
          id,
          error: issue('BUDGET', 'Composed artifact exceeds its byte budget'),
        })
        return
      }
      let derivedValues
      let calculationDiagnostics = []
      if (candidate.calculations?.length && artifactSchema.safeParse(candidate).success) {
        try {
          const initial = Object.fromEntries(
            candidate.stateSchema.fields.map((f) => [f.id, f.initial]),
          )
          derivedValues = (await executeCalculations(candidate, initial)).values
        } catch (error) {
          calculationDiagnostics = [
            {
              code: error.code ?? 'CALCULATION_EXECUTION',
              message: error.message,
              path: error.path ?? ['calculations'],
              statementId: error.calculationId ? '$derived_' + error.calculationId : undefined,
              retryable: false,
            },
          ]
        }
      }
      const result = validateArtifact(candidate, { derivedValues, calculationDiagnostics })
      parentPort.postMessage({ id, result: { ...result, artifact: candidate } })
    } catch (error) {
      parentPort.postMessage({ id, error: issue('VALIDATION_FAILED', error.message) })
    }
  })
}

// A bounded single-worker queue. The timer starts when a job is dispatched;
// waiting jobs never borrow another job's CPU budget. Killing a timed-out worker
// rejects its job and queued jobs, and the next call starts a fresh worker.
export function createIsolatedValidator({
  workerUrl = new URL(import.meta.url),
  startupMs = 15000,
  timeoutMs = 1500,
  maxPending = 8,
} = {}) {
  let worker = null
  let ready = null
  let readyReject = null
  let queue = []
  let active = null
  let nextId = 0
  let startupTimer
  let reserved = 0
  const error = (details) => Object.assign(new Error(details.message), details)
  function shutdown(details) {
    const err = error(details)
    const old = worker
    worker = null
    ready = null
    clearTimeout(startupTimer)
    readyReject?.(err)
    readyReject = null
    if (active) {
      clearTimeout(active.timer)
      active.reject(err)
      active = null
    }
    for (const job of queue) {
      job.reject(err)
    }
    queue = []
    if (old) {
      old.removeAllListeners()
      void old.terminate()
    }
  }
  function pump() {
    if (!worker || active || !queue.length) {
      return
    }
    active = queue.shift()
    worker.ref()
    active.timer = setTimeout(
      () =>
        shutdown(issue('VALIDATION_TIMEOUT', 'Validation exceeded its isolated time budget', true)),
      active.timeoutMs,
    )
    worker.postMessage({ id: active.id, artifact: active.artifact, patch: active.patch })
  }
  function start() {
    if (worker) {
      return ready
    }
    const current = new Worker(workerUrl, {
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
    })
    worker = current
    ready = new Promise((resolve, reject) => {
      readyReject = reject
      startupTimer = setTimeout(
        () =>
          shutdown(
            issue('VALIDATION_STARTUP', 'Validator could not start within its budget', true),
          ),
        startupMs,
      )
      current.on('message', (message) => {
        if (worker !== current) {
          return
        }
        if (message.ready) {
          clearTimeout(startupTimer)
          readyReject = null
          current.unref()
          resolve()
          return
        }
        if (!active || message.id !== active.id) {
          return
        }
        const job = active
        active = null
        clearTimeout(job.timer)
        if (message.error) {
          job.reject(error(message.error))
        } else {
          job.resolve(message.result)
        }
        pump()
        if (!active) {
          current.unref()
        }
      })
      current.on('error', () =>
        shutdown(issue('VALIDATION_WORKER', 'Isolated validator failed or exhausted memory', true)),
      )
      current.on('exit', (code) => {
        if (worker === current) {
          shutdown(issue('VALIDATION_WORKER', `Isolated validator exited (${code})`, true))
        }
      })
    })
    return ready
  }
  return {
    async validate(artifact, { patch, timeoutMs: budget = timeoutMs } = {}) {
      if (reserved >= maxPending) {
        throw error(issue('VALIDATION_BUSY', 'Validator is busy; retry shortly', true))
      }
      reserved++
      try {
        await start()
        return await new Promise((resolve, reject) => {
          queue.push({ id: ++nextId, artifact, patch, timeoutMs: budget, resolve, reject })
          pump()
        })
      } finally {
        reserved--
      }
    },
    close() {
      shutdown(issue('VALIDATION_CLOSED', 'Validator closed', true))
    },
  }
}
const shared = isMainThread ? createIsolatedValidator() : null
export const validateArtifactIsolated = (artifact, options) => shared.validate(artifact, options)
export const closeValidator = () => shared?.close()
