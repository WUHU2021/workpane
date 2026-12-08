import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

async function reservePort() {
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  return port
}

test(
  'loopback by default and optional authenticated web hosting share the same workspace',
  { timeout: 25000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'workpane-hosting-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const local = 'http://127.0.0.1:' + (await reservePort())
    const port = await reservePort()
    const upstream = 'http://127.0.0.1:' + port
    const externalHost = 'workspace.example.test'
    const browserOrigin = 'https://' + externalHost
    const password = randomBytes(24).toString('hex')
    const auth = 'Basic ' + Buffer.from('workpane:' + password).toString('base64')
    const env = {
      PATH: process.env.PATH,
      WORKPANE_LOCAL_ORIGIN: local,
      WORKPANE_DATA_DIR: dir,
      WORKPANE_PUSH_DISABLED: 'true',
    }
    const nodeFlags = ['--disable-warning=ExperimentalWarning']
    let child
    let serverStderr = ''
    async function stop() {
      if (child?.exitCode !== null || child.signalCode) {
        return
      }
      const exit = once(child, 'exit')
      child.kill()
      await exit
    }
    t.after(stop)
    async function start(extra = {}) {
      child = spawn(process.execPath, [...nodeFlags, 'scripts/local-install.mjs', 'server'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...env, ...extra },
      })
      child.stderr.on('data', (chunk) => {
        serverStderr += chunk
      })
      await Promise.race([
        new Promise((resolve) =>
          child.stdout.on('data', (chunk) => {
            if (chunk.includes('Workpane ready')) {
              resolve()
            }
          }),
        ),
        once(child, 'exit').then(() => {
          throw Error('Workpane failed to start')
        }),
      ])
    }

    await start()
    assert.equal((await fetch(local)).status, 200)
    await assert.rejects(fetch(upstream))
    const tokenPath = join(dir, 'operator-token')
    const token = (await readFile(tokenPath, 'utf8')).trim()
    assert.equal((await stat(tokenPath)).mode & 0o777, 0o600)
    const client = new Client({ name: 'hosting-regression', version: '1' })
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [...nodeFlags, 'scripts/local-install.mjs', 'mcp'],
      env,
      stderr: 'pipe',
    })
    let mcpStderr = ''
    transport.stderr.on('data', (chunk) => {
      mcpStderr += chunk
    })
    await client.connect(transport)
    t.after(() => client.close())
    const created = await client.callTool({
      name: 'create_workspace',
      arguments: { title: 'Shared browser workspace' },
    })
    assert.ok(!created.isError, created.content[0].text)
    const workspace = JSON.parse(created.content[0].text)
    const discovery = await client.callTool({
      name: 'list_operations',
      arguments: { workspaceId: workspace.id, domain: 'task' },
    })
    assert.ok(!discovery.isError, discovery.content[0].text)
    assert.ok(
      JSON.parse(discovery.content[0].text).operations.some(
        (row) => row.operation === 'task-create',
      ),
    )
    const task = await client.callTool({
      name: 'workspace_task_create',
      arguments: {
        workspaceId: workspace.id,
        input: { title: 'Local task with push disabled', requestId: randomUUID() },
      },
    })
    assert.ok(!task.isError, task.content[0].text)

    await stop()
    assert.doesNotMatch(serverStderr, /SQLite is an experimental feature/)
    assert.doesNotMatch(mcpStderr, /SQLite is an experimental feature/)
    await start({
      WORKPANE_WEB_ORIGIN: browserOrigin,
      WORKPANE_WEB_HOST: '0.0.0.0',
      WORKPANE_WEB_PORT: String(port),
      WORKPANE_WEB_PASSWORD: password,
    })
    const rewritten = await fetch(upstream)
    assert.equal(rewritten.status, 403)
    assert.deepEqual(await rewritten.json(), {
      error: 'Unexpected host. Expected Host: ' + externalHost,
    })
    const web = (path, headers = {}, options = {}) =>
      new Promise((resolve, reject) => {
        const req = request(
          upstream + path,
          { method: options.method, headers: { Host: externalHost, ...headers } },
          async (res) => {
            try {
              const chunks = []
              for await (const chunk of res) {
                chunks.push(chunk)
              }
              resolve(
                new Response(Buffer.concat(chunks), {
                  status: res.statusCode,
                  headers: res.headers,
                }),
              )
            } catch (error) {
              reject(error)
            }
          },
        )
        req.on('error', reject)
        req.end(options.body)
      })
    const unauthenticated = await web('/')
    assert.equal(unauthenticated.status, 401)
    assert.match(unauthenticated.headers.get('www-authenticate'), /^Basic/)
    assert.equal((await web('/', { Authorization: 'Bearer ' + token })).status, 401)
    assert.equal((await web('/', { Authorization: 'Basic invalid' })).status, 401)
    assert.equal((await web('/', { Authorization: auth })).status, 200)
    const loaded = await web('/api/workspaces/' + workspace.id + '?metadata=true', {
      Authorization: auth,
    })
    assert.equal((await loaded.json()).title, 'Shared browser workspace')
    const post = { method: 'POST', body: '{}' }
    assert.equal((await web('/api/experience/capture', { Authorization: auth }, post)).status, 403)
    assert.equal(
      (
        await web(
          '/api/v1/workspace/operation-index',
          {
            Authorization: auth,
            Origin: browserOrigin,
            'Sec-Fetch-Site': 'same-origin',
            'Content-Type': 'application/json',
          },
          post,
        )
      ).status,
      403,
    )
    for (let attempt = 0; attempt < 10; attempt++) {
      assert.equal((await web('/', { Authorization: 'Basic invalid' })).status, 401)
    }
    const limited = await web('/', { Authorization: 'Basic invalid' })
    assert.equal(limited.status, 429)
    assert.equal(limited.headers.get('retry-after'), '60')
    assert.equal((await web('/', { Authorization: auth })).status, 200)
    assert.equal((await fetch(local)).status, 200)
  },
)
