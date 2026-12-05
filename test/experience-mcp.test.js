import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { experienceCaptureInput } from '../src/experience/capture-contract.js'

test('native MCP discovers exact typed Experience schemas and returns capture images over local bearer transport', async (t) => {
  const requests = []
  const http = createServer(async (req, res) => {
    let body = ''
    for await (const c of req) {
      body += c
    }
    requests.push({
      url: req.url,
      body: JSON.parse(body),
      authorization: req.headers.authorization,
    })
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify(
        req.url.endsWith('/capture')
          ? {
              sourceHash: 'a'.repeat(64),
              captures: [{ phase: 'before', mimeType: 'image/jpeg', data: 'c3ludGhldGlj' }],
            }
          : { synthetic: true },
      ),
    )
  })
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => http.close(resolve)))
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['src/mcp.js'],
    cwd: new URL('..', import.meta.url).pathname,
    env: {
      PATH: process.env.PATH,
      WORKPANE_TOKEN: 'synthetic-local-test-token',
      WORKPANE_LOCAL_ORIGIN: 'http://127.0.0.1:' + http.address().port,
    },
    stderr: 'pipe',
  })
  const client = new Client({ name: 'experience-offline-test', version: '1' })
  t.after(() => client.close())
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.ok(tools.some((x) => x.name === 'workpane_design_start'))
  assert.ok(tools.some((x) => x.name === 'workpane_experience_draft'))
  assert.ok(!tools.some((x) => x.name.includes('composition')))
  const draft = tools.find((x) => x.name === 'workpane_experience_draft')
  assert.ok(JSON.stringify(draft.inputSchema).includes('stateSchema'))
  assert.ok(!JSON.stringify(draft.inputSchema).includes('additionalProperties":true'))
  const workspaceId = '00000000-0000-4000-8000-000000000001'
  await client.callTool({
    name: 'workpane_design_start',
    arguments: { workspaceId, input: { intent: 'Compare synthetic choices' } },
  })
  assert.equal(requests[0].url, '/api/experience/design-start')
  assert.equal(requests[0].authorization, 'Bearer synthetic-local-test-token')
  const input = experienceCaptureInput.parse({
    target: { kind: 'draft', draftId: workspaceId, draftVersion: 1 },
    actions: [{ type: 'fill', target: 'row:a:amount', value: '' }],
  })
  const result = await client.callTool({
    name: 'workpane_capture_preview',
    arguments: { workspaceId, input },
  })
  assert.equal(requests[1].url, '/api/experience/capture')
  assert.equal(result.content[1].type, 'image')
  assert.equal(result.content[1].data, 'c3ludGhldGlj')
  assert.ok(!result.content[0].text.includes('c3ludGhldGlj'))
})

test('ordinary scoped-only native MCP does not advertise owner Experience authoring', async (t) => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['src/mcp.js'],
    cwd: new URL('..', import.meta.url).pathname,
    env: { PATH: process.env.PATH, WORKPANE_WORKSPACE_TOKEN: 'synthetic-scoped-token' },
    stderr: 'pipe',
  })
  const client = new Client({ name: 'scoped-discovery-test', version: '1' })
  t.after(() => client.close())
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.ok(
    !tools.some(
      (x) =>
        x.name.startsWith('workpane_experience_') ||
        x.name === 'workpane_design_start' ||
        x.name === 'workpane_capture_preview',
    ),
  )
  assert.ok(tools.some((x) => x.name === 'workspace_task_get'))
})
