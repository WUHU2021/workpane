// Persistent isolated acceptance server. Never inherits production configuration.
// node test/helpers/experience-serve.js /tmp/experience-acceptance-manifest.json
import { writeFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { experienceServer } from './experience-server.js'
const manifestPath = process.argv[2]
if (!manifestPath) {
  throw Error('Supply a manifest output path; it contains only synthetic credentials.')
}
const cleanups = []
const fixture = await experienceServer({ after: (fn) => cleanups.push(fn) }, { capture: true })
const manifest = {
  testRunId: randomUUID(),
  production: false,
  pushDisabled: true,
  origin: fixture.origin,
  token: fixture.token,
  scopedToken: fixture.scoped,
  workspaceId: fixture.workspace.id,
  foreignWorkspaceId: fixture.foreign.id,
  taskId: fixture.task.id,
  stateDirectory: fixture.dir,
  pid: process.pid,
}
await writeFile(resolve(manifestPath), JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 })
console.log(
  'Isolated Experience acceptance server ready: ' +
    fixture.origin +
    '; manifest ' +
    resolve(manifestPath),
)
let stopping = false
async function stop() {
  if (stopping) {
    return
  }
  stopping = true
  for (const cleanup of cleanups.reverse()) {
    await cleanup()
  }
  await unlink(resolve(manifestPath)).catch(() => {})
  process.exit(0)
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
