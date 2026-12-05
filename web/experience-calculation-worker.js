import wasmLocation from '@jitl/quickjs-wasmfile-release-sync/wasm?url'
import { initializeCalculations, executeCalculations } from '../src/experience/calculation-core.js'

// Only finite JSON crosses this boundary. Author code runs in a fresh QuickJS
// context with no browser objects, network, clock, timers or host callbacks.
initializeCalculations({ wasmLocation })
  .then(() => postMessage({ type: 'ready' }))
  .catch(() => postMessage({ type: 'failure', code: 'CALCULATION_RUNTIME' }))
self.onmessage = async ({ data }) => {
  if (data.type !== 'calculate') {
    return
  }
  try {
    const { values } = await executeCalculations(
      { calculations: data.calculations, stateSchema: data.stateSchema },
      data.state,
    )
    postMessage({ type: 'result', id: data.id, values })
  } catch (error) {
    postMessage({
      type: 'result',
      id: data.id,
      error: {
        code: error.code || 'CALCULATION_EXECUTION',
        message: error.message,
        calculationId: error.calculationId,
      },
    })
  }
}
