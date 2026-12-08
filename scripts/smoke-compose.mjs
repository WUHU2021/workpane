import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { feeEditor } from '../docs/examples/experience-fixtures.js'

async function localAddress() {
  const handle = createServer().listen(0, '127.0.0.1')
  await once(handle, 'listening')
  const origin = 'http://127.0.0.1:' + handle.address().port
  await new Promise((resolve) => handle.close(resolve))
  return origin
}

const project = 'workpane-smoke-' + randomBytes(4).toString('hex')
const tag = process.env.WORKPANE_IMAGE_TAG || project
const image = 'workpane-local:' + tag
const origin = await localAddress()
const recoveredOrigin = await localAddress()
const scratch = await mkdtemp(tmpdir() + '/workpane-compose-')
const useSudo = process.env.WORKPANE_DOCKER_SUDO === 'true'
const docker = useSudo ? 'sudo' : 'docker'
const prefix = useSudo ? ['-n', 'docker'] : []
const compose = ['compose', '-p', project]
const restoredName = project + '-restored'
const composeEnvironment = {
  WORKPANE_IMAGE_TAG: tag,
  WORKPANE_LOCAL_ORIGIN: origin,
  WORKPANE_PUSH_DISABLED: 'true',
}
const composeArgs = (args) => [...compose, ...args]
function run(args, capture = false) {
  const environment =
    useSudo && args[0] === 'compose'
      ? ['-n', '--preserve-env=' + Object.keys(composeEnvironment).join(','), 'docker']
      : prefix
  const result = spawnSync(docker, [...environment, ...args], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...composeEnvironment },
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    throw new Error('Docker step failed: ' + args.slice(0, 3).join(' '))
  }
  return result.stdout?.trim()
}
const quiet = (args) => {
  try {
    run(args)
  } catch {}
}
async function connect({ containerId } = {}) {
  const composePrefix = useSudo
    ? ['-n', '--preserve-env=' + Object.keys(composeEnvironment).join(','), 'docker']
    : prefix
  const execArgs = containerId
    ? [...prefix, 'exec', '-i', containerId]
    : [...composePrefix, ...composeArgs(['exec', '-T', 'app'])]
  const client = new Client({ name: 'isolated-release-smoke', version: '1' })
  await client.connect(
    new StdioClientTransport({
      command: docker,
      args: [
        ...execArgs,
        'node',
        '--disable-warning=ExperimentalWarning',
        'scripts/local-install.mjs',
        'mcp',
      ],
      env: { PATH: process.env.PATH, HOME: process.env.HOME, ...composeEnvironment },
    }),
  )
  return client
}
async function waitHealthy(url) {
  for (let i = 0; i < 30; i++) {
    if ((await fetch(url + '/api/version').catch(() => null))?.ok) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 750))
  }
  throw new Error('App did not become reachable.')
}
const fixture = await readFile('public/workpane-192.png')
const dataMount = project + '_data:/data:ro'
const scratchMount = scratch + ':/review'
let receipt
let workspaceId
let task
let plan
let uploaded
let restoredContainerStarted = false

try {
  const boot = process.env.WORKPANE_SMOKE_REUSE_IMAGE === 'true' ? '--no-build' : '--build'
  run(composeArgs(['up', boot, '-d', '--wait']))
  await waitHealthy(origin)
  const previewInfo = JSON.parse(
    run(['inspect', run(composeArgs(['ps', '-q', 'preview']), true)], true),
  )[0]
  assert.equal(previewInfo.HostConfig.NetworkMode, 'none')
  assert.equal(previewInfo.HostConfig.ReadonlyRootfs, true)
  assert.ok(previewInfo.HostConfig.CapDrop.includes('ALL'))
  assert.equal(previewInfo.Config.User, 'node')
  assert.ok(previewInfo.Mounts.every((mount) => mount.Destination !== '/data'))

  const direct = await connect({ containerId: run(composeArgs(['ps', '-q', 'app']), true) })
  try {
    const guide = await direct.callTool({ name: 'get_guide', arguments: {} })
    assert.ok(!guide.isError, guide.content[0]?.text)
  } finally {
    await direct.close()
  }

  const client = await connect()
  try {
    const call = async (name, args) => {
      const result = await client.callTool({ name, arguments: args })
      assert.ok(!result.isError, result.content[0]?.text)
      return result.content
    }
    const json = async (name, args) => JSON.parse((await call(name, args))[0].text)
    const { id } = await json('create_workspace', { title: 'Synthetic lab assembly' })
    workspaceId = id
    await json('get_guide', {})
    assert.ok((await json('list_workspaces', {})).some((row) => row.id === workspaceId))
    const example = await json('workpane_experience_catalog', {
      workspaceId,
      input: { example: 'object-comparison' },
    })
    const exampleBlocks = await call('workpane_capture_preview', {
      workspaceId,
      input: example.previewRequest,
    })
    assert.equal(exampleBlocks[1].mimeType, 'image/jpeg')
    assert.ok(Buffer.from(exampleBlocks[1].data, 'base64').length > 1000)
    const start = await json('workpane_design_start', {
      workspaceId,
      input: { intent: 'Compare invented lab assembly costs' },
    })
    const tools = new Set((await client.listTools()).tools.map((tool) => tool.name))
    for (const name of Object.values(start.tools)) {
      assert.ok(tools.has(name), name)
    }
    const index = await json('list_operations', { workspaceId, domain: 'experience' })
    assert.ok(index.operations.length >= 8)
    for (const entry of index.operations) {
      assert.ok(tools.has(entry.typedFacade), entry.operation)
    }

    const requestId = () => randomUUID()
    const runExperience = (operation, input) =>
      json('workpane_experience_' + operation, { workspaceId, input })
    let draft = await runExperience('draft', { artifact: feeEditor, requestId: requestId() })
    const imageBlocks = await call('workpane_capture_preview', {
      workspaceId,
      input: {
        target: { kind: 'draft', draftId: draft.draftId, draftVersion: draft.draftVersion },
        width: 390,
        locale: 'en-US',
      },
    })
    assert.equal(imageBlocks[1].type, 'image')
    assert.ok(Buffer.from(imageBlocks[1].data, 'base64').length > 1000)
    const reflection =
      'The synthetic assembly separates missing inputs from complete totals and keeps the editor beside its result.'
    const review = draft.challenges
      .filter((item) => !item.reflection && item.scope !== 'final')
      .map(({ scope }) => ({ scope, reflection }))
    const base = () => ({
      draftId: draft.draftId,
      expectedVersion: draft.draftVersion,
      sourceHash: draft.sourceHash,
      requestId: requestId(),
    })
    if (review.length) {
      draft = await runExperience('review', { ...base(), reviews: review })
    }
    draft = await runExperience('review', {
      ...base(),
      scope: 'final',
      reflection,
      previewEvidence: {
        sourceHash: draft.sourceHash,
        viewport: 390,
        observed:
          'The actual JPEG rendered at narrow width. This smoke checks the transport and protocol evidence only.',
      },
    })
    receipt = await runExperience('commit', {
      draftId: draft.draftId,
      expectedVersion: draft.draftVersion,
      requestId: requestId(),
    })
    await runExperience('state_patch', {
      contentId: receipt.contentId,
      revisionId: receipt.revisionId,
      scope: 'workspace',
      expectedVersion: 0,
      requestId: requestId(),
      changes: [{ path: ['fees', { recordId: 'air' }, 'amount'], value: 312 }],
    })
    task = await json('workspace_task_create', {
      workspaceId,
      input: { title: 'Check the sensor quote', requestId: requestId() },
    })
    plan = await json('workspace_reminder_save', {
      workspaceId,
      input: {
        requestId: requestId(),
        taskId: task.id,
        schedule: {
          title: 'Review the synthetic quote',
          level: 'information',
          when: {
            local: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 19),
            zone: 'UTC',
          },
        },
      },
    })
    const credential = run(composeArgs(['exec', '-T', 'app', 'cat', '/data/operator-token']), true)
    const attachment = await fetch(origin + '/api/assets/upload', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + credential,
        'Content-Type': 'application/octet-stream',
        'X-Workpane-Upload': Buffer.from(
          JSON.stringify({
            workspaceId,
            requestId: requestId(),
            filename: 'icon-fixture.png',
            sizeBytes: fixture.length,
          }),
        ).toString('base64url'),
      },
      body: fixture,
    })
    assert.equal(attachment.status, 201)
    uploaded = await attachment.json()
    console.log(
      'Clean Compose: Workspace, typed discovery, draft, real JPEG, review, publication, saved state, task, future reminder and asset verified.',
    )
  } finally {
    await client.close()
  }

  run(composeArgs(['stop']))
  const backupProcess = [
    'run',
    '--rm',
    '--network',
    'none',
    '--user',
    '0:0',
    '-v',
    dataMount,
    '-v',
    scratchMount,
    image,
  ]
  run([...backupProcess, 'node', 'scripts/data-backup.mjs', 'backup', '/data', '/review/archive'])
  run([
    ...backupProcess,
    'node',
    'scripts/data-backup.mjs',
    'restore',
    '/review/archive',
    '/review/restored',
  ])
  run([...backupProcess, 'chown', '-R', '1000:1000', '/review/restored'])
  run([
    'run',
    '-d',
    '--name',
    restoredName,
    '--network',
    'host',
    '-v',
    scratch + '/restored:/data',
    '-e',
    'WORKPANE_DATA_DIR=/data',
    '-e',
    'WORKPANE_LOCAL_ORIGIN=' + recoveredOrigin,
    '-e',
    'WORKPANE_PUSH_DISABLED=true',
    image,
    'node',
    'scripts/local-install.mjs',
    'server',
  ])
  restoredContainerStarted = true
  await waitHealthy(recoveredOrigin)
  const restoredToken = run(['exec', restoredName, 'cat', '/data/operator-token'], true)
  async function restored(path, input) {
    const response = await fetch(recoveredOrigin + path, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + restoredToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    })
    assert.ok(response.ok, await response.clone().text())
    return response.json()
  }
  const ref = {
    workspaceId,
    contentId: receipt.contentId,
    revisionId: receipt.revisionId,
    scope: 'workspace',
  }
  const state = await restored('/api/experience/state-read', ref)
  assert.equal(state.values.fees[0].amount, 312)
  const asset = await fetch(
    recoveredOrigin +
      '/api/assets/' +
      workspaceId +
      '/' +
      uploaded.assetId +
      '/' +
      uploaded.revisionId,
  )
  assert.equal(asset.status, 200)
  assert.deepEqual(Buffer.from(await asset.arrayBuffer()), fixture)
  const readTask = await restored('/api/v1/workspace/task-get', {
    workspaceId,
    input: { id: task.id },
  })
  assert.equal(readTask.task.id, task.id)
  const readPlan = await restored('/api/v1/workspace/reminder-get', {
    workspaceId,
    input: { id: plan.id },
  })
  assert.equal(readPlan.id, plan.id)
  assert.equal(readPlan.state, 'active')
  console.log(
    'Stopped backup and fresh restore: retained Experience state, original asset, task and one future reminder. Device push disabled throughout.',
  )
} finally {
  if (restoredContainerStarted) {
    quiet(['rm', '-f', restoredName])
  }
  quiet(composeArgs(['down', '--volumes']))
  if (process.getuid) {
    quiet([
      'run',
      '--rm',
      '--network',
      'none',
      '--user',
      '0:0',
      '-v',
      scratchMount,
      image,
      'chown',
      '-R',
      process.getuid() + ':' + process.getgid(),
      '/review',
    ])
  }
  await rm(scratch, { recursive: true, force: true })
}
