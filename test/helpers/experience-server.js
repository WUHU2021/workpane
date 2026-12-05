import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer as netServer } from 'node:net'
import { createServer as httpServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { openStore } from '../../src/store.js'
import { openTaskStore } from '../../src/tasks/store.js'
import { experienceCaptureRenderer } from '../../src/experience/capture-renderer.js'

export async function experienceServer(t, { capture = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'experience-http-'))
  const pre = openStore(dir)
  const workspace = pre.createWorkspace({ title: 'HTTP synthetic fixture' }, 'loopback')
  const foreign = pre.createWorkspace({ title: 'Foreign synthetic fixture' }, 'foreign')
  const taskStore = openTaskStore(dir, {
    workspace: (id) => pre.getWorkspace(id, 0),
    validateReference() {},
  })
  const task = taskStore.writeTask(
    { id: 'loopback', workspace: workspace.id, verified: true },
    { workspaceId: workspace.id, title: 'Synthetic check', requestId: randomUUID() },
    'create',
  )
  taskStore.close()
  pre.close()
  const previewSocket = join(dir, 'preview.sock')
  let renderer
  let worker
  if (capture) {
    renderer = experienceCaptureRenderer(new URL('../../dist/', import.meta.url).pathname)
    worker = httpServer(async (req, res) => {
      try {
        let body = ''
        for await (const c of req) {
          body += c
        }
        const result = await renderer.render(JSON.parse(body))
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(result))
      } catch (e) {
        res.writeHead(e.status ?? 503, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ code: e.code ?? 'PREVIEW_RENDER_FAILED', error: e.message }))
      }
    })
    worker.listen(previewSocket)
    await once(worker, 'listening')
  }
  const probe = netServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const origin = 'http://127.0.0.1:' + probe.address().port
  probe.close()
  await once(probe, 'close')
  const token = randomUUID()
  const scoped = randomUUID()
  const server = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'src/server.js'],
    {
      cwd: new URL('../../', import.meta.url).pathname,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        ...(process.env.PLAYWRIGHT_BROWSERS_PATH
          ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH }
          : {}),
        WORKPANE_LOCAL_ORIGIN: origin,
        WORKPANE_TOKEN: token,
        WORKPANE_DATA_DIR: dir,
        WORKPANE_PUSH_DISABLED: 'true',
        WORKPANE_HTML_AUTHORING_DISABLED: 'true',
        ...(capture ? { WORKPANE_PREVIEW_SOCKET: previewSocket } : {}),
        WORKPANE_WORKSPACE_GRANTS_JSON: JSON.stringify([
          {
            principal: 'synthetic-agent',
            digest: createHash('sha256').update(scoped).digest('hex'),
            workspaceIds: [workspace.id],
            taskOwner: 'loopback',
            write: true,
          },
        ]),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  let logs = ''
  server.stderr.on('data', (c) => {
    logs += c
  })
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }
    if (worker) {
      await new Promise((r) => worker.close(r))
    }
    await renderer?.close()
    await rm(dir, { recursive: true, force: true })
  })
  await Promise.race([
    new Promise((resolve) =>
      server.stdout.on('data', (c) => {
        if (c.includes('Workpane ready')) {
          resolve()
        }
      }),
    ),
    once(server, 'exit').then(() => {
      throw Error('Isolated server exited: ' + logs)
    }),
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Error('Isolated server did not start: ' + logs)), 20000)
      timer.unref()
    }),
  ])
  async function request(path, body, credential = token) {
    const res = await fetch(origin + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(credential ? { authorization: 'Bearer ' + credential } : {}),
      },
      body: JSON.stringify(body),
    })
    return { status: res.status, body: await res.json() }
  }
  async function ok(path, body) {
    const response = await request(path, body)
    if (response.status >= 300) {
      throw Error(JSON.stringify(response))
    }
    return response.body
  }
  const run = (operation, input) =>
    ok('/api/experience/' + operation, { workspaceId: workspace.id, input })
  let sequence = 0
  const mutate = (op, input) => run(op, { requestId: 'http-' + ++sequence, ...input })
  return { dir, origin, token, scoped, workspace, foreign, task, request, ok, run, mutate }
}
