import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chromium } from '@playwright/test'
import { openStore } from '../src/store.js'

test(
  'Stage 2 two independent MCP clients, one Workspace source, actor scopes, timeline and restart',
  { timeout: 45000 },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'workpane-stage2-'))
    const core = openStore(directory)
    const workspace = core.createWorkspace({ title: 'Stage 2 collaboration fixture' }).id
    const other = core.createWorkspace({ title: 'Separate fixture' }).id
    core.close()
    const probe = createServer().listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const origin = 'http://127.0.0.1:' + probe.address().port
    probe.close()
    await once(probe, 'close')
    const tokens = [randomUUID(), randomUUID()]
    const digest = (token) => createHash('sha256').update(token).digest('hex')
    const grants = tokens.map((token, i) => ({
      principal: 'agent-' + i,
      digest: digest(token),
      workspaceIds: [workspace],
      taskOwner: 'loopback',
      write: true,
      push: i === 1,
    }))
    const admin = randomUUID()
    const env = {
      PATH: process.env.PATH,
      WORKPANE_TOKEN: admin,
      WORKPANE_LOCAL_ORIGIN: origin,
      WORKPANE_DATA_DIR: directory,
      WORKPANE_WORKSPACE_GRANTS_JSON: JSON.stringify(grants),
      WORKPANE_PUSH_DISABLED: 'true',
    }
    let child
    const start = async () => {
      child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      await Promise.race([
        new Promise((resolve) =>
          child.stdout.on('data', (value) => {
            if (value.includes('Workpane ready')) {
              resolve()
            }
          }),
        ),
        once(child, 'exit').then(() => {
          throw Error('Service failed to start')
        }),
      ])
    }
    const stop = async () => {
      if (child.exitCode === null) {
        const exit = once(child, 'exit')
        child.kill()
        const kill = setTimeout(() => child.kill('SIGKILL'), 1800)
        try {
          await exit
        } finally {
          clearTimeout(kill)
        }
      }
    }
    t.after(async () => {
      await stop()
      await rm(directory, { recursive: true, force: true })
    })
    await start()
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const clients = []
    for (let i = 0; i < 2; i++) {
      const client = new Client({ name: 'stage2-agent-' + i, version: '1' })
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ['src/mcp.js'],
          env: {
            PATH: process.env.PATH,
            WORKPANE_LOCAL_ORIGIN: origin,
            WORKPANE_WORKSPACE_TOKEN: tokens[i],
          },
        }),
      )
      clients.push(client)
      t.after(() => client.close())
    }
    async function call(index, operation, input = {}) {
      const result = await clients[index].callTool({
        name: 'workspace_' + operation.replaceAll('-', '_'),
        arguments: { workspaceId: workspace, input },
      })
      assert.equal(Boolean(result.isError), false, JSON.stringify(result))
      return JSON.parse(result.content[0].text)
    }
    async function post(token, op, scope = workspace, input = {}) {
      const response = await fetch(origin + '/api/v1/workspace/' + op, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId: scope, input }),
      })
      return { status: response.status, body: await response.json() }
    }
    const discovered = await clients[0].callTool({
      name: 'list_operations',
      arguments: { workspaceId: workspace, domain: 'reminder' },
    })
    assert.equal(Boolean(discovered.isError), false)
    assert.ok(
      JSON.parse(discovered.content[0].text).operations.some(
        (row) => row.operation === 'reminder-save',
      ),
    )
    const detail = await clients[0].callTool({
      name: 'describe_operation',
      arguments: { workspaceId: workspace, operation: 'reminder-save' },
    })
    assert.equal(Boolean(detail.isError), false)
    assert.ok(JSON.parse(detail.content[0].text).inputSchema.oneOf[0].properties.schedule)
    const forbidden = await clients[0].callTool({
      name: 'list_operations',
      arguments: { workspaceId: other },
    })
    assert.equal(forbidden.isError, true)
    assert.equal(JSON.parse(forbidden.content[0].text).code, 'FORBIDDEN')
    const document = await call(0, 'content-publish', {
      title: 'Synthetic briefing',
      text: '# Briefing\n\nReview this decision.',
      kind: 'markdown',
    })
    const taskInput = { title: 'Verify briefing', requestId: randomUUID() }
    const task = await call(0, 'task-create', taskInput)
    assert.equal((await call(0, 'task-create', taskInput)).id, task.id)
    const requestId = randomUUID()
    const when = { local: new Date(Date.now() + 3600000).toISOString().slice(0, 19), zone: 'UTC' }
    const badReminder = await post(tokens[0], 'reminder-save', workspace, {
      requestId,
      taskId: task.id,
      title: 'One reminder',
      level: 'information',
      schedule: { when },
    })
    assert.equal(badReminder.status, 400)
    assert.ok(badReminder.body.issues.some((issue) => issue.path === 'schedule.title'))
    assert.ok(badReminder.body.issues.some((issue) => issue.path === 'schedule.level'))
    const reminder = await call(0, 'reminder-save', {
      requestId,
      taskId: task.id,
      schedule: { title: 'One reminder', level: 'information', when },
    })
    const notification = {
      requestId: randomUUID(),
      schedule: { title: 'Standalone', level: 'information', when },
    }
    const wrongOperation = await post(tokens[0], 'notification-schedule', workspace, {
      ...notification,
      taskId: task.id,
    })
    assert.equal(wrongOperation.status, 400)
    assert.ok(wrongOperation.body.issues.some((issue) => issue.path === 'taskId'))
    const wrongFrequency = await post(tokens[0], 'notification-schedule', workspace, {
      ...notification,
      schedule: { ...notification.schedule, recurrence: { frequency: 'once' } },
    })
    assert.equal(wrongFrequency.status, 400)
    assert.ok(
      wrongFrequency.body.issues.some((issue) => issue.path === 'schedule.recurrence.frequency'),
    )
    const standalone = await call(0, 'notification-schedule', notification)
    assert.equal((await call(0, 'reminder-get', { id: standalone.id })).taskId, null)
    const repeatInputs = {
      taskId: null,
      requestId: randomUUID(),
      schedule: {
        title: 'Scoped repeating alarm',
        level: 'alarm',
        when: { local: new Date(Date.now() + 7200000).toISOString().slice(0, 19), zone: 'UTC' },
        recurrence: { frequency: 'interval', amount: 1, unit: 'hours' },
      },
    }
    assert.equal((await post(tokens[0], 'reminder-save', workspace, repeatInputs)).status, 403)
    const repeated = await call(1, 'reminder-save', repeatInputs)
    assert.ok(repeated.nextOccurrence.id)
    assert.equal((await call(1, 'reminder-get', { id: repeated.id })).workspaceId, workspace)
    const skipped = await call(1, 'reminder-save', {
      id: repeated.id,
      expectedVersion: repeated.version,
      action: 'skip',
      requestId: randomUUID(),
    })
    assert.equal(skipped.nextOccurrence.scheduledAt - repeated.nextOccurrence.scheduledAt, 3600000)
    assert.equal(
      (
        await post(tokens[0], 'reminder-save', workspace, {
          id: repeated.id,
          expectedVersion: skipped.version,
          action: 'resume',
          requestId: randomUUID(),
        })
      ).status,
      403,
    )
    await call(1, 'reminder-cancel', {
      id: repeated.id,
      expectedVersion: skipped.version,
      requestId: randomUUID(),
    })
    assert.equal((await call(1, 'reminder-get', { id: repeated.id })).nextOccurrence, null)
    t.diagnostic(
      JSON.stringify({
        recurring: repeated.id,
        first: repeated.nextOccurrence,
        skipped: skipped.nextOccurrence,
        cancelled: true,
        restricted: 403,
      }),
    )
    await call(0, 'state-write', { key: 'threshold', value: 17, expectedVersion: 0 })
    const snap = await call(1, 'snapshot')
    assert.equal(snap.tasks.items[0].id, task.id)
    const starting = await call(1, 'checkpoint-advance', {
      workflow: 'handoff',
      expectedVersion: 0,
      cursor: snap.watermark,
      dispositions: [],
      baseline: { proof: snap.proof, reason: 'Reviewed initial Workspace objects' },
    })
    assert.equal(starting.version, 1)
    assert.equal((await call(0, 'checkpoint-get', { workflow: 'handoff' })).version, 0)
    assert.equal((await post(tokens[0], 'snapshot', other)).status, 403)
    assert.equal((await post(tokens[0], 'snapshot', workspace, { actor: 'admin' })).status, 400)
    const page = await browser.newPage({ viewport: { width: 393, height: 800 }, hasTouch: true })
    page.setDefaultTimeout(6500)
    await page.goto(origin + '/tasks?workspace=' + workspace)
    await page.getByRole('button', { name: '完成 Verify briefing', exact: true }).click()
    await page.getByRole('button', { name: '撤销完成' }).waitFor()
    assert.equal((await call(1, 'reminder-get', { id: reminder.id })).state, 'cancelled')
    const before = await call(1, 'changes', { cursor: starting.cursor, limit: 1 })
    assert.equal(before.hasMore, true)
    assert.equal(
      (
        await post(tokens[1], 'checkpoint-advance', workspace, {
          workflow: 'handoff',
          expectedVersion: 1,
          cursor: before.nextCursor,
          dispositions: [],
        })
      ).status,
      409,
    )
    const updated = await call(1, 'content-update', {
      contentId: document.id,
      expectedRevision: document.revisionId,
      text: '# Briefing\n\nVerified in second session.',
    })
    assert.equal(updated.id, document.id)
    const next = await call(1, 'changes', { cursor: before.nextCursor })
    assert.ok(
      next.events.every((e) => e.revision !== updated.revisionId),
      'bounded page excluded later write',
    )
    const processed = [...before.events, ...next.events].map((e) => ({
      eventId: e.eventId,
      status: 'processed',
    }))
    const advanced = await call(1, 'checkpoint-advance', {
      workflow: 'handoff',
      expectedVersion: 1,
      cursor: next.nextCursor,
      dispositions: processed,
    })
    assert.equal(advanced.version, 2)
    const later = await call(0, 'changes', { cursor: next.nextCursor })
    assert.ok(later.events.some((e) => e.revision === updated.revisionId))
    await page.goto(origin + '/w/' + workspace)
    await page.getByRole('button', { name: '工作台菜单' }).click()
    await page.getByRole('menuitem', { name: '工作空间动态' }).click()
    await page
      .getByRole('dialog', { name: '工作空间动态' })
      .getByText('内容 · 发布修订')
      .first()
      .waitFor()
    await page.close()
    await stop()
    await start()
    assert.equal((await call(1, 'checkpoint-get', { workflow: 'handoff' })).version, 2)
    assert.equal((await call(0, 'task-get', { id: task.id })).task.state, 'completed')
    assert.equal(
      (
        await call(0, 'content-get', { contentId: document.id, revisionId: updated.revisionId })
      ).text.includes('second session'),
      true,
    )
    await stop()
    env.WORKPANE_WORKSPACE_GRANTS_JSON = JSON.stringify(grants.slice(0, 1))
    await start()
    assert.equal((await post(tokens[1], 'snapshot')).status, 403)
    assert.equal((await post(tokens[0], 'snapshot')).status, 200)
    console.log(
      'Stage 2 evidence',
      JSON.stringify({
        workspace,
        document: document.id,
        revision: updated.revisionId,
        task: task.id,
        reminder: reminder.id,
        processed: processed.length,
        checkpointVersion: advanced.version,
      }),
    )
  },
)
