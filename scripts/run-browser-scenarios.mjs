import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'

async function runScenario(file, env) {
  const processOptions = { env: { ...process.env, ...env }, stdio: 'inherit' }
  const child = spawn(process.execPath, [file], processOptions)
  const [code, signal] = await once(child, 'exit')
  if (code !== 0) {
    throw new Error(`Browser scenario ${file} exited with ${signal ?? code}`)
  }
}

const artifacts = process.env.WORKPANE_SCENARIO_ARTIFACTS
  ? resolve(process.env.WORKPANE_SCENARIO_ARTIFACTS)
  : await mkdtemp(join(tmpdir(), 'workpane-browser-scenarios-'))
await mkdir(artifacts, { recursive: true })
console.log('Browser scenario artifacts', artifacts)
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })

try {
  await server.listen()
  const [origin] = server.resolvedUrls.local
  await runScenario('test/e2e/experience-task-ref-ui.mjs', {
    EXPERIENCE_TASK_REF_URL: new URL('test/e2e/experience-task-ref.html', origin).href,
    EXPERIENCE_TASK_REF_ARTIFACTS: join(artifacts, 'task-ref'),
  })
} finally {
  await server.close()
}

await runScenario('test/e2e/experience-calculation-input-ui.mjs', {
  EXPERIENCE_UI_ARTIFACTS: join(artifacts, 'calculation-input'),
})
