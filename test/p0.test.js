import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { link, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chromium, webkit } from '@playwright/test'

const token = randomBytes(36).toString('hex')
const workspaceInput = { title: 'P0 Integration Workspace', summary: 'Release integration fixture' }
let dir
let origin
let processHandle
let mcp
let env
let workspace
let release
const file = (path, data) => ({ path, data })
const makePackage = (workspaceId, title) => ({
  workspaceId,
  title,
  kind: 'markdown',
  entry: 'index.md',
  files: [file('index.md', '# Published example')],
})

test('workspace archive is reversible from the switcher and preserves a published Home', async () => {
  const title = 'Workspace lifecycle fixture'
  const item = await call('create_workspace', { title })
  const home = await call('publish_content', {
    workspaceId: item.id,
    title: 'Lifecycle Home',
    kind: 'markdown',
    entry: 'index.md',
    files: [file('index.md', '# Original Home')],
  })
  await call('update_workspace', { workspaceId: item.id, homeContentId: home.id })
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1250, height: 850 } })
    await page.goto(origin + '/w/' + item.id)
    await page.getByRole('heading', { name: 'Original Home', exact: true }).waitFor()
    await menuAction(page, '工作台菜单', '归档工作空间')
    await page.getByRole('heading', { name: '工作空间已归档' }).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).click()
    assert.deepEqual(await call('list_workspaces', { query: title }), [])
    assert.equal(
      (await call('list_workspaces', { query: title, status: 'archived' }))[0].id,
      item.id,
    )
    await menuAction(page, '工作台菜单', '切换工作空间')
    await page.getByRole('button', { name: '查看已归档工作空间' }).click()
    await page.getByRole('button', { name: title, exact: true }).click()
    await menuAction(page, '工作台菜单', '恢复工作空间')
    await page.getByRole('heading', { name: '工作空间已恢复' }).waitFor()
    assert.equal((await call('get_workspace', { workspaceId: item.id })).homeContentId, home.id)
    assert.equal((await call('list_workspaces', { query: title }))[0].id, item.id)
  } finally {
    await browser.close()
  }
})
test('Restore an empty archived workspace while another workspace remains open', async () => {
  const showing = await call('create_workspace', { title: 'Visible pane workspace' })
  const archived = await call('create_workspace', { title: 'Empty archived workspace' })
  await call('publish_content', {
    ...makePackage(showing.id, 'Visible document'),
    files: [file('index.md', '# Keep this document open')],
  })
  await call('set_workspace_lifecycle', { workspaceId: archived.id, action: 'archive' })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await page.goto(origin + '/w/' + showing.id)
    const original = page.getByRole('heading', { name: 'Keep this document open', exact: true })
    await original.waitFor()
    const node = await original.elementHandle()
    const nav = page.getByRole('navigation', { name: '工作台导航' })
    await nav.getByRole('link', { name: '工作空间', exact: true }).click()
    const library = page.locator('aside.library')
    await library.getByRole('button', { name: '查看已归档工作空间' }).click()
    await library.getByRole('button', { name: archived.title, exact: true }).click()
    await library.getByRole('button', { name: '恢复工作空间', exact: true }).click()
    await page.getByRole('heading', { name: '工作空间已恢复' }).waitFor()
    assert.equal(await node.evaluate((element) => element.isConnected), true)
    assert.equal((await call('get_workspace', { workspaceId: archived.id })).status, 'active')
    assert.equal((await call('get_workspace', { workspaceId: showing.id })).status, 'active')
  } finally {
    await browser.close()
  }
})

async function request(path, data, auth = true, headers = {}) {
  return fetch(origin + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      ...(auth ? { authorization: 'Bearer ' + token } : {}),
      'content-type': 'application/json',
      ...headers,
    },
    body: data ? JSON.stringify(data) : undefined,
  })
}
async function start() {
  processHandle = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'src/server.js'],
    { env, stdio: ['ignore', 'pipe', 'inherit'] },
  )
  const startup = new Promise((resolve, reject) => {
    processHandle.stdout.on('data', (value) => {
      if (value.toString().includes('Workpane ready')) {
        resolve()
      }
    })
    processHandle.once('exit', (code) => reject(new Error('Server exited during startup: ' + code)))
  })
  await startup
}
async function stop() {
  if (processHandle?.exitCode === null) {
    const exit = once(processHandle, 'exit')
    processHandle.kill('SIGTERM')
    await exit
  }
}
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'workpane-test-'))
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  origin = 'http://127.0.0.1:' + probe.address().port
  probe.close()
  await once(probe, 'close')
  env = {
    ...process.env,
    WORKPANE_TOKEN: token,
    WORKPANE_LOCAL_ORIGIN: origin,
    WORKPANE_DATA_DIR: dir,
    WORKPANE_DICTATION_COMMAND_JSON: '',
    WORKPANE_FILE_ROOTS_JSON: '',
  }
  await start()
  mcp = new Client({ name: 'workpane-integration', version: '1.0.0' })
  await mcp.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--disable-warning=ExperimentalWarning', 'src/mcp.js'],
      env,
    }),
  )
})
after(async () => {
  await mcp?.close()
  await stop()
  if (dir) {
    await rm(dir, { recursive: true, force: true })
  }
})
async function call(name, args) {
  const result = await mcp.callTool({ name, arguments: args })
  assert.equal(result.isError, undefined, result.content[0]?.text)
  return JSON.parse(result.content[0].text)
}
async function menuAction(page, menu, action) {
  await page.getByRole('button', { name: menu, exact: true }).click()
  await page
    .getByRole('menu', { name: menu, exact: true })
    .getByRole('menuitem', { name: action, exact: true })
    .click()
}

async function publishNavigationFixture() {
  const first = await call('create_workspace', { title: 'Navigation source' })
  const second = await call('create_workspace', { title: 'Navigation destination' })
  const publish = (workspaceId, title, body) =>
    call('publish_content', {
      workspaceId,
      title,
      kind: 'markdown',
      entry: 'index.md',
      files: [file('index.md', body)],
    })
  const destination = await publish(second.id, 'Destination', '# Navigation Destination')
  const middle = await publish(
    first.id,
    'Middle',
    '# Navigation Middle\n\n[Across workspaces](/w/' +
      second.id +
      '?utm_source=regression&revision=' +
      destination.revisionId +
      '&content=' +
      destination.id +
      ')',
  )
  const source = await publish(
    first.id,
    'Source',
    '# Navigation Source\n\n[Within workspace](/w/' + first.id + '?content=' + middle.id + ')',
  )

  return { first, second, destination, source }
}

async function checkPaneHistory(page, { first, second, destination, source }) {
  await page.addInitScript(
    ({ firstId, secondId, wrongId }) => {
      localStorage.setItem(
        'workpane.layout.' + firstId,
        JSON.stringify({
          trails: [[{ workspaceId: secondId, reference: { id: wrongId, follow: true } }], []],
        }),
      )
    },
    { firstId: first.id, secondId: second.id, wrongId: destination.id },
  )
  await page.goto(
    origin + '/w/' + first.id + '?content=' + source.id + '&revision=' + source.revisionId,
  )
  const pane = page.getByRole('region', { name: '窗格 1' })
  const back = pane.getByRole('button', { name: '窗格 1 返回' })
  const heading = (name) => pane.getByRole('heading', { name, exact: true })
  await heading('Navigation Source').waitFor()
  assert.equal(await back.count(), 0)
  await pane.getByRole('link', { name: 'Within workspace' }).click()
  await heading('Navigation Middle').waitFor()
  await pane.getByRole('link', { name: 'Across workspaces' }).click()
  await heading('Navigation Destination').waitFor()
  await page.reload()
  await heading('Navigation Destination').waitFor()
  await back.click()
  await heading('Navigation Middle').waitFor()
  await back.click()
  await heading('Navigation Source').waitFor()
  assert.equal(await back.count(), 0)
}

async function checkWorkspaceTab(page, first) {
  const heading = (name) =>
    page.getByRole('region', { name: '窗格 1' }).getByRole('heading', { name, exact: true })
  await menuAction(page, '工作台菜单', '上下双窗格')
  const secondPane = page.getByRole('region', { name: '窗格 2' })
  await secondPane.getByRole('button', { name: '打开内容到窗格 2' }).click()
  await page.getByRole('button', { name: 'Middle', exact: true }).click()
  const secondHeading = secondPane.getByRole('heading', {
    name: 'Navigation Middle',
    exact: true,
  })
  const nav = (name) =>
    page.getByRole('navigation', { name: '工作台导航' }).getByRole('link', { name, exact: true })
  for (const [label, path] of [
    ['任务', '/tasks'],
    ['通知', '/notifications'],
    ['设置', '/settings'],
  ]) {
    await nav(label).click()
    await page.waitForURL((url) => url.pathname === path)
    await nav('工作空间').click()
    await heading('Navigation Source').waitFor()
    await secondHeading.waitFor()
    assert.equal(new URL(page.url()).pathname, '/w/' + first.id)
    assert.equal(await nav('工作空间').getAttribute('aria-expanded'), 'false')
  }

  await checkCatalogPreservesPanes({ page, nav, first, heading, secondHeading })
}

async function delayWorkspaceMetadata(page) {
  await page.evaluate(() => {
    const original = window.fetch
    window.fetch = async (resource, options) => {
      const url = new URL(resource, location.href)
      if (url.searchParams.has('metadata') && url.pathname.startsWith('/api/workspaces/')) {
        await new Promise((resolve) => setTimeout(resolve, 1300))
      }
      return original(resource, options)
    }
  })
}

async function checkCatalogPreservesPanes({ page, nav, first, heading, secondHeading }) {
  const library = page.locator('aside.library')
  const originalHeading = await secondHeading.elementHandle()
  await delayWorkspaceMetadata(page)
  for (const [workspaceName, pageName] of [
    ['Navigation source', 'Middle'],
    ['Navigation destination', 'Destination'],
  ]) {
    await nav('工作空间').click()
    await library.getByRole('heading', { name: '所有工作空间' }).waitFor()
    assert.equal(new URL(page.url()).pathname, '/w/' + first.id)
    await library.getByRole('button', { name: workspaceName, exact: true }).click()
    if (workspaceName === 'Navigation destination') {
      await library.locator('.loading-list[data-visible]').waitFor()
    }
    await library.getByRole('button', { name: pageName, exact: true }).waitFor()
    assert.equal(await originalHeading.evaluate((element) => element.isConnected), true)
    await library.getByRole('button', { name: '关闭内容栏' }).click()
    await heading('Navigation Source').waitFor()
    await secondHeading.waitFor()
  }
}

test('Workspace tab resumes split panes and its catalog does not change pane history', async () => {
  const fixture = await publishNavigationFixture()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } })
    page.setDefaultTimeout(7000)
    await checkPaneHistory(page, fixture)
    await checkWorkspaceTab(page, fixture.first)
    const initialCatalog = await browser.newPage({ viewport: { width: 390, height: 800 } })
    await initialCatalog.goto(origin + '/workspaces')
    await initialCatalog.getByRole('heading', { name: '所有工作空间' }).waitFor()
    await initialCatalog.getByRole('button', { name: 'Navigation source', exact: true }).click()
    await initialCatalog.waitForURL((url) => url.pathname === '/w/' + fixture.first.id)
    const middle = initialCatalog
      .locator('aside.library')
      .getByRole('button', { name: 'Middle', exact: true })
    await middle.waitFor()
    assert.equal(await initialCatalog.locator('.pane').getByRole('heading').count(), 0)
    await middle.click()
    await initialCatalog.getByRole('heading', { name: 'Navigation Middle' }).waitFor()
  } finally {
    await browser.close()
  }
})

async function publishDirectoryFixture() {
  const directoryWorkspace = await call('create_workspace', { title: 'Directory order fixture' })
  const folder = (name, parentId = null) =>
    call('manage_folder', {
      workspaceId: directoryWorkspace.id,
      action: 'create',
      name,
      parentId,
    })
  const publish = (title, folderId = null) =>
    call('publish_content', {
      workspaceId: directoryWorkspace.id,
      title,
      folderId,
      kind: 'markdown',
      entry: 'index.md',
      files: [file('index.md', '# ' + title)],
    })
  const olderFolder = await folder('A older folder')
  const newerFolder = await folder('Z newer folder')
  await folder('Nested folder', newerFolder.id)
  const home = await publish('Fixture Home', olderFolder.id)
  await call('update_workspace', { workspaceId: directoryWorkspace.id, homeContentId: home.id })
  const updatedFile = await publish('Original file')
  await publish('Older update')
  await call('update_content', {
    workspaceId: directoryWorkspace.id,
    contentId: updatedFile.id,
    title: 'Z latest update',
  })
  await publish('Nested file', newerFolder.id)

  return directoryWorkspace
}

test('opening the Workspace directory reveals and highlights the active nested page', async () => {
  const { workspaceId, contentId } = await publishRevealFixture()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 620 }, hasTouch: true })
    await page.addInitScript((id) => {
      localStorage.setItem(
        'workpane.explorer.' + id,
        JSON.stringify({
          view: 'recent',
          expanded: [],
          sortBy: 'name',
          sortDirection: 'asc',
        }),
      )
    }, workspaceId)
    await page.goto(origin + '/w/' + workspaceId + '?content=' + contentId)
    await checkPageReveal(page)
  } finally {
    await browser.close()
  }
})

test('leaving focus mode reveals the active page once the directory is visible', async () => {
  const { workspaceId, contentId } = await publishRevealFixture()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 620 } })
    await page.addInitScript((id) => {
      localStorage.setItem('workpane.shell', JSON.stringify({ focused: true }))
      localStorage.setItem(
        'workpane.explorer.' + id,
        JSON.stringify({
          view: 'folders',
          expanded: [],
          sortBy: 'name',
          sortDirection: 'asc',
        }),
      )
    }, workspaceId)
    await page.goto(origin + '/w/' + workspaceId + '?content=' + contentId)
    await page.getByRole('heading', { name: 'Site visit notes', exact: true }).waitFor()
    await page.locator('.focus-exit').click()
    const directory = page.getByRole('list', { name: '文件夹', exact: true })
    const current = directory.getByRole('button', { name: 'Site visit notes', exact: true })
    await current.waitFor()
    assert.equal(await current.getAttribute('aria-current'), 'page')
    assert.ok(await isRevealedInDirectory(current))
  } finally {
    await browser.close()
  }
})

async function publishRevealFixture() {
  const space = await call('create_workspace', { title: 'Directory demo' })
  const folder = (name, parentId = null) =>
    call('manage_folder', {
      workspaceId: space.id,
      action: 'create',
      name,
      parentId,
    })
  const parent = await folder('Project folder')
  const child = await folder('Site visits', parent.id)
  const publish = (title) =>
    call('publish_content', {
      workspaceId: space.id,
      title,
      folderId: child.id,
      kind: 'markdown',
      entry: 'index.md',
      files: [file('index.md', '# ' + title)],
    })
  const target = await publish('Site visit notes')
  for (let i = 1; i <= 14; i++) {
    await publish('Archive note ' + String(i).padStart(2, '0'))
  }
  return { workspaceId: space.id, contentId: target.id }
}

async function checkPageReveal(page) {
  const heading = page.getByRole('heading', { name: 'Site visit notes', exact: true })
  const open = page.getByRole('button', { name: '打开内容栏' })
  const directory = page.getByRole('list', { name: '文件夹', exact: true })
  const parent = directory.getByRole('button', { name: 'Project folder', exact: true })
  const child = directory.getByRole('button', { name: 'Site visits', exact: true })
  const current = directory.getByRole('button', { name: 'Site visit notes', exact: true })
  await heading.waitFor()
  await open.click()
  await current.waitFor()
  assert.equal(await parent.getAttribute('aria-expanded'), 'true')
  assert.equal(await child.getAttribute('aria-expanded'), 'true')
  assert.equal(await current.getAttribute('aria-current'), 'page')
  assert.ok(await isRevealedInDirectory(current))
  await child.click()
  assert.equal(await child.getAttribute('aria-expanded'), 'false')
  await page.locator('aside.library').getByRole('button', { name: '关闭内容栏' }).click()
  await heading.waitFor()
  await open.click()
  await current.waitFor()
  assert.equal(await current.getAttribute('aria-current'), 'page')
  if (process.env.WORKPANE_REVEAL_EVIDENCE) {
    await page.setViewportSize({ width: 390, height: 1080 })
    await page.screenshot({ path: process.env.WORKPANE_REVEAL_EVIDENCE })
  }
}

function isRevealedInDirectory(current) {
  return current.evaluate((row) => {
    const tree = row.closest('ul')
    const item = row.getBoundingClientRect()
    const bounds = tree.getBoundingClientRect()
    return tree.scrollTop > 0 && item.top >= bounds.top && item.bottom <= bounds.bottom + 1
  })
}

test('Workspace directory pins Home and aligns and sorts each folder level', async () => {
  const directoryWorkspace = await publishDirectoryFixture()
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await page.goto(origin + '/w/' + directoryWorkspace.id + '?view=contents')
    const directory = page.getByRole('list', { name: '文件夹', exact: true })
    const row = (name) => directory.getByRole('button', { name, exact: true })
    const labels = () => directory.locator('.explorer-label strong').allTextContents()
    const iconX = async (name) => (await row(name).locator('.explorer-item-icon').boundingBox()).x
    await checkDirectoryOrder(row, labels)
    await checkDirectoryIconLayout(row, iconX)
    if (process.env.WORKPANE_DIRECTORY_EVIDENCE) {
      await directory.screenshot({ path: process.env.WORKPANE_DIRECTORY_EVIDENCE })
    }
    await row('A older folder').click()
    assert.equal(await row('工作空间主页').count(), 1)
    await row('工作空间主页').click()
    await page.getByRole('heading', { name: 'Fixture Home', exact: true }).waitFor()
  } finally {
    await browser.close()
  }
})

async function checkDirectoryOrder(row, labels) {
  await row('工作空间主页').waitFor()
  assert.deepEqual(await labels(), [
    'Fixture Home',
    'Z newer folder',
    'A older folder',
    'Z latest update',
    'Older update',
  ])
  await row('Z newer folder').click()
  assert.equal(await row('Z newer folder').getAttribute('aria-expanded'), 'true')
  assert.deepEqual(await labels(), [
    'Fixture Home',
    'Z newer folder',
    'Nested folder',
    'Nested file',
    'A older folder',
    'Z latest update',
    'Older update',
  ])
}

async function checkDirectoryIconLayout(row, iconX) {
  const rootX = await iconX('工作空间主页')
  assert.equal(await iconX('Z newer folder'), rootX)
  assert.equal(await iconX('Z latest update'), rootX)
  const nestedX = await iconX('Nested folder')
  assert.ok(nestedX > rootX)
  assert.equal(await iconX('Nested file'), nestedX)
  assert.ok(
    await row('Nested file').evaluate(
      (el) => parseFloat(getComputedStyle(el, '::before').width) > 0,
    ),
  )
}

test('MCP publishes two workspaces and reads immutable revisions with conflict checks', async () => {
  const { tools } = await mcp.listTools()
  const names = new Set(tools.map((tool) => tool.name))
  for (const name of [
    'list_workspaces',
    'create_workspace',
    'get_workspace',
    'publish_content',
    'get_content',
  ]) {
    assert.ok(names.has(name))
  }
  workspace = await call('create_workspace', workspaceInput)
  const other = await call('create_workspace', { title: 'Other Workspace' })
  assert.notEqual(workspace.id, other.id)
  assert.equal((await call('list_workspaces', { query: 'integration' }))[0].id, workspace.id)
  const first = await call('publish_content', makePackage(workspace.id, '互动示例'))
  release = await call('publish_content', {
    ...makePackage(workspace.id, '互动示例'),
    contentId: first.id,
    expectedRevision: first.revisionId,
  })
  assert.notEqual(first.revisionId, release.revisionId)
  const historical = await call('get_content', {
    contentId: first.id,
    revisionId: first.revisionId,
    excerpt: true,
  })
  assert.match(historical.text, /# Published example/)
  const stale = await request('/api/content', {
    ...makePackage(workspace.id, 'Stale'),
    contentId: first.id,
    expectedRevision: first.revisionId,
  })
  assert.equal(stale.status, 409)
  const publishDenied = await request(
    '/api/content',
    makePackage(workspace.id, 'Write denied'),
    false,
  )
  assert.equal(publishDenied.status, 403)
  const bad = await request('/api/content', {
    ...makePackage(workspace.id, 'Bad package'),
    files: [file('../index.md', 'test')],
  })
  assert.equal(bad.status, 400)
  const oversizedFile = Buffer.alloc(24 * 1024 * 1024 + 1)
  const large = await request('/api/content', {
    ...makePackage(workspace.id, 'Oversized'),
    files: [{ path: 'index.md', encoding: 'base64', data: oversizedFile.toString('base64') }],
  })
  assert.equal(large.status, 413)
  const md = await call('publish_content', {
    workspaceId: workspace.id,
    title: '说明',
    kind: 'markdown',
    entry: 'readme.md',
    files: [file('readme.md', '# 验收说明\n\n**内容可读。**')],
  })
  assert.match(
    (await (await request('/api/content/' + md.id, null, false)).json()).markup,
    /<strong>内容可读。<\/strong>/,
  )
  const png = await call('publish_content', {
    workspaceId: workspace.id,
    title: '图片素材',
    kind: 'image',
    entry: 'preview.png',
    files: [
      {
        path: 'preview.png',
        encoding: 'base64',
        data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aioAAAAASUVORK5CYII=',
      },
    ],
  })
  const partial = await request('/media/' + png.id + '/' + png.revisionId, null, false, {
    range: 'bytes=0-7',
  })
  assert.equal(partial.status, 206)
  assert.equal((await partial.arrayBuffer()).byteLength, 8)
  await stop()
  await start()
  assert.equal((await call('get_workspace', { workspaceId: workspace.id })).content.length, 3)
  assert.equal(
    (await call('get_content', { contentId: first.id, revisionId: first.revisionId })).revisionId,
    first.revisionId,
  )
})

for (const [name, browserType, width] of [
  ['Chromium', chromium, 1024],
  ...(process.env.WORKPANE_TEST_WEBKIT === 'true' ? [['WebKit', webkit, 480]] : []),
]) {
  test(`${name} opens documents, preserves two-pane layout, and restores it on refresh`, async () => {
    const browser = await browserType.launch(
      name === 'WebKit' && process.env.WORKPANE_WEBKIT_EXECUTABLE
        ? { executablePath: process.env.WORKPANE_WEBKIT_EXECUTABLE }
        : {},
    )
    try {
      const page = await browser.newPage({ viewport: { width, height: 760 } })
      await page.goto(origin + release.link)
      await page.getByRole('heading', { name: 'Published example' }).waitFor()
      await page.getByRole('button', { name: '上下双窗格' }).click()
      const paneOne = page.getByRole('region', { name: '窗格 1' })
      const paneTwo = page.getByRole('region', { name: '窗格 2' })
      await paneTwo.getByRole('button', { name: '打开内容到窗格 2' }).click()
      await page.getByRole('button', { name: '说明', exact: true }).click()
      await paneTwo.getByRole('heading', { name: '验收说明' }).waitFor()
      const separator = page.getByRole('separator', { name: '调整窗格比例' })
      const before = await paneOne.boundingBox()
      await separator.press('ArrowDown')
      const after = await paneOne.boundingBox()
      assert.ok(after.height > before.height)
      await paneTwo.getByRole('button', { name: '最大化窗格' }).click()
      assert.ok(!(await paneOne.isVisible()))
      await paneTwo.getByRole('button', { name: '恢复布局' }).click()
      await page.reload()
      await paneTwo.getByRole('heading', { name: '验收说明' }).waitFor()
      assert.ok(await paneOne.isVisible())
      assert.equal(await separator.getAttribute('aria-valuenow'), '58')
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    } finally {
      await browser.close()
    }
  })
}

test('content tools copy Markdown and display the source file for the selected revision', async () => {
  const workspace = await call('create_workspace', { title: 'Copy and source fixture' })
  const markdown =
    '# Keep the original\n\n- First\n- **Second**\n\n' + 'long-line-'.repeat(80) + '\n'
  const note = await call('publish_content', {
    workspaceId: workspace.id,
    title: 'Original Markdown',
    kind: 'markdown',
    entry: 'readme.md',
    files: [file('readme.md', markdown)],
  })
  const exact = await request(
    '/api/content/' + note.id + '/copy?revision=' + note.revisionId,
    null,
    false,
  )
  assert.deepEqual(await exact.json(), { format: 'markdown', text: markdown })
  const plaintext = 'a'.repeat(63_999) + '🙂' + 'end'
  const large = await call('publish_content', {
    workspaceId: workspace.id,
    title: 'Chunked source',
    kind: 'text',
    entry: 'long.txt',
    files: [file('long.txt', plaintext)],
  })
  const sourcePath = '/api/content/' + large.id + '/source?revision=' + large.revisionId
  const first = await (await request(sourcePath, null, false)).json()
  assert.equal(first.nextOffset, 63_999)
  const second = await (
    await request(sourcePath + '&offset=' + first.nextOffset, null, false)
  ).json()
  assert.equal(first.text + second.text, plaintext)
  assert.equal(second.nextOffset, null)

  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 650 },
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    await page.goto(origin + note.link)
    await menuAction(page, '窗格 1 操作', '查看源码')
    const source = page.getByLabel('源码', { exact: true })
    await source.waitFor()
    assert.equal(await source.textContent(), markdown)
    const wrap = page.getByRole('button', { name: '自动换行' })
    const scrolls = () => source.evaluate((element) => element.scrollWidth > element.clientWidth)
    assert.equal(await wrap.getAttribute('aria-pressed'), 'true')
    assert.equal(await scrolls(), false)
    await wrap.click()
    assert.equal(await scrolls(), true)

    const fallback = await browser.newPage()
    await fallback.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('Denied')) },
      })
    })
    await fallback.goto(origin + note.link)
    await menuAction(fallback, '窗格 1 操作', '复制正文')
    const textarea = fallback.getByRole('textbox', { name: '可复制正文' })
    await textarea.waitFor()
    assert.equal(await textarea.inputValue(), markdown)
  } finally {
    await browser.close()
  }
})

test('image notes persist across browsers and stay attached to the exact revision', async () => {
  const workspace = await call('create_workspace', { title: 'Annotation fixture' })
  const engine = process.env.WORKPANE_ANNOTATION_BROWSER === 'webkit' ? webkit : chromium
  const browser = await engine.launch()
  try {
    const fixture = await browser.newPage({ viewport: { width: 720, height: 460 } })
    await fixture.setContent(
      '<main style="background:#eeeeff;height:420px;padding:12px"><h1>Review fixture</h1><p>Choose a point or a region.</p></main>',
    )
    const bytes = await fixture.screenshot()
    await fixture.close()
    const input = {
      workspaceId: workspace.id,
      title: 'Review image',
      kind: 'image',
      entry: 'image.png',
      files: [{ path: 'image.png', encoding: 'base64', data: bytes.toString('base64') }],
    }
    const published = await call('publish_content', input)
    const reference = {
      workspaceId: workspace.id,
      contentId: published.id,
      revisionId: published.revisionId,
    }
    const page = await browser.newPage({ viewport: { width: 480, height: 730 }, hasTouch: true })
    await page.goto(origin + published.link)
    const canvas = page.locator('.image-review-canvas')
    await page.getByRole('button', { name: '点选' }).click()
    const firstBounds = await canvas.boundingBox()
    const dial = page.getByRole('dialog')
    if (engine === chromium) {
      await page.touchscreen.tap(
        Math.round(firstBounds.x + firstBounds.width * 0.3),
        Math.round(firstBounds.y + firstBounds.height * 0.3),
      )
    } else {
      await canvas.press('ArrowLeft')
      await canvas.press('Enter')
    }
    await dial.getByRole('heading', { name: '点批注' }).waitFor()
    await dial.getByRole('textbox', { name: '备注' }).fill('Check the heading position')
    await dial.getByRole('button', { name: '保存批注' }).click()
    await page.getByRole('button', { name: /点批注 · Check the heading position/ }).waitFor()

    await page.getByRole('button', { name: '框选' }).click()
    const box = await canvas.boundingBox()
    const start = {
      x: Math.round(box.x + box.width * 0.55),
      y: Math.round(box.y + box.height * 0.5),
    }
    const end = { x: Math.round(box.x + box.width * 0.85), y: Math.round(box.y + box.height * 0.8) }
    if (engine === chromium) {
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await cdp.detach()
    } else {
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(end.x, end.y, { steps: 4 })
      await page.mouse.up()
    }
    await dial.getByRole('heading', { name: '区域批注' }).waitFor()
    await dial.getByRole('textbox', { name: '备注' }).fill('Leave more space inside this region')
    await dial.getByRole('button', { name: '保存批注' }).click()
    await page.getByRole('button', { name: /区域批注 · Leave more space/ }).waitFor()

    const agent = await call('get_annotations', reference)
    assert.equal(agent.annotations.length, 2)
    const [area, point] = agent.annotations
    assert.equal(point.region.kind, 'point')
    assert.equal(point.note, 'Check the heading position')
    assert.equal(area.region.kind, 'rectangle')
    assert.equal(area.note, 'Leave more space inside this region')
    assert.ok(Math.abs(area.region.x - 0.55) < 0.02)
    assert.ok(Math.abs(area.region.width - 0.3) < 0.02)
    assert.equal(area.reference.revisionId, published.revisionId)
    const first = await call('get_annotations', { ...reference, limit: 1 })
    assert.equal(
      (await call('get_annotations', { ...reference, before: first.next })).annotations[0].id,
      point.id,
    )
    await page.reload()
    await page.getByRole('button', { name: /区域批注 · Leave more space/ }).click()
    await dial.getByText('Leave more space inside this region', { exact: true }).waitFor()

    const payload = {
      reference,
      region: { kind: 'rectangle', x: 0.8, y: 0.5, width: 0.5, height: 0.2 },
      note: 'Outside image',
      requestId: randomUUID(),
    }
    assert.equal((await request('/api/annotations', payload, false)).status, 403)
    assert.equal((await request('/api/annotations', payload)).status, 400)
    const next = await call('publish_content', {
      ...input,
      contentId: published.id,
      expectedRevision: published.revisionId,
    })
    assert.deepEqual(
      (await call('get_annotations', { ...reference, revisionId: next.revisionId })).annotations,
      [],
    )
    assert.equal((await call('get_annotations', reference)).annotations.length, 2)
    const other = await call('create_workspace', { title: 'Unrelated annotations' })
    const cross = await mcp.callTool({
      name: 'get_annotations',
      arguments: { ...reference, workspaceId: other.id },
    })
    assert.equal(cross.isError, true)
  } finally {
    await browser.close()
  }
})

const EXPERIENCE_NOTES_ARTIFACT = {
  program:
    'root = Col([heading, notes])\nheading = Title("Site visit notes")\n$note = ""\nnotes = TextArea($note, "Observations", "Add an observation", 3)',
  stateSchema: {
    version: 1,
    fields: [
      {
        id: 'note',
        type: 'string',
        scope: 'workspace',
        nullable: false,
        initial: '',
        meaning: 'Observations',
      },
    ],
  },
  calculations: [],
  actions: [],
  assets: [],
  sources: [],
}

test('Experience TextArea dictates into a draft and saves only on request', async () => {
  const space = await call('create_workspace', { title: 'Site Visit Notes' })
  const content = await call('publish_content', {
    workspaceId: space.id,
    title: 'Visit notes',
    kind: 'markdown',
    entry: 'index.md',
    files: [file('index.md', '# Visit notes')],
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await mockExperienceMicrophone(page)
    const fixture = await mockExperienceNotes(page, content.id)
    await page.goto(origin + '/w/' + space.id + '?content=' + content.id)
    await checkExperienceDictation(page, fixture)
  } finally {
    await browser.close()
  }
})

async function mockExperienceMicrophone(page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    })
    window.MediaRecorder = class {
      mimeType = 'audio/webm'
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        queueMicrotask(() => {
          this.ondataavailable({ data: new Blob(['fixture'], { type: 'audio/webm' }) })
          this.onstop()
        })
      }
    }
  })
}

async function mockExperienceNotes(page, id) {
  const fixture = { available: true, saved: 'Check [draft] upstairs.', writes: 0 }
  await page.route('**/api/content/' + id + '?*', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: {
        ...(await response.json()),
        kind: 'experience',
        experience: EXPERIENCE_NOTES_ARTIFACT,
      },
    })
  })
  await page.route('**/api/experience/state-{read,patch}', (route) => {
    if (route.request().url().endsWith('state-patch')) {
      fixture.saved = route.request().postDataJSON().changes[0].value
      fixture.writes++
    }
    return route.fulfill({ json: { version: fixture.writes + 1, values: { note: fixture.saved } } })
  })
  await page.route('**/api/dictation', (route) =>
    route.fulfill({
      json:
        route.request().method() === 'GET'
          ? { available: fixture.available, maxSeconds: 60 }
          : { text: 'window latch' },
    }),
  )
  return fixture
}

async function checkExperienceDictation(page, fixture) {
  const note = page.getByRole('textbox', { name: 'Observations' })
  const mic = page.getByRole('button', { name: '开始语音输入' })
  await note.waitFor()
  await mic.waitFor()
  if (process.env.WORKPANE_TEXTAREA_EVIDENCE) {
    await page.screenshot({ path: process.env.WORKPANE_TEXTAREA_EVIDENCE + '-ready.png' })
  }
  await note.evaluate((el) => el.setSelectionRange(6, 13))
  await mic.click()
  await page.getByRole('button', { name: '停止录音并转写' }).click()
  await page.waitForFunction(
    () =>
      document.querySelector('textarea[aria-label="Observations"]')?.value ===
      'Check window latch upstairs.',
  )
  assert.equal(fixture.writes, 0)
  if (process.env.WORKPANE_TEXTAREA_EVIDENCE) {
    await page.screenshot({ path: process.env.WORKPANE_TEXTAREA_EVIDENCE + '-transcribed.png' })
  }
  await page.locator('[data-experience-id="save-state"]').click()
  await page.waitForFunction(
    () => document.querySelector('[data-experience-id="save-state"]').disabled,
  )
  assert.equal(fixture.saved, 'Check window latch upstairs.')
  assert.equal(fixture.writes, 1)
  fixture.available = false
  await page.reload()
  await note.waitFor()
  assert.equal(await mic.count(), 0)
  await note.fill('Manual input still works')
  assert.equal(await note.inputValue(), 'Manual input still works')
}

test('dictation inserts at the selected text, can repeat, and discards a cancelled recording', async () => {
  await stop()
  env.WORKPANE_DICTATION_COMMAND_JSON = JSON.stringify([
    process.execPath,
    '-e',
    `
    const data = []; process.stdin.on('data', chunk => data.push(chunk));
    process.stdin.on('end', () => setTimeout(() => {
      if (process.env.WORKPANE_DICTATION_MIME !== 'audio/webm' || !Buffer.concat(data).length) process.exit(1);
      console.log(JSON.stringify({text:'语音'}));
    }, 450));
  `,
  ])
  await start()
  const info = await (await request('/api/dictation', null, false)).json()
  assert.equal(info.available, true)
  const denied = await fetch(origin + '/api/dictation', {
    method: 'POST',
    headers: { 'Content-Type': 'audio/webm' },
    body: 'audio',
  })
  assert.equal(denied.status, 403)
  const shell = await fetch(origin)
  assert.match(shell.headers.get('permissions-policy'), /microphone=\(self\)/)
  const browser = await (
    process.env.WORKPANE_DICTATION_BROWSER === 'webkit' ? webkit : chromium
  ).launch()
  try {
    const page = await browser.newPage({ viewport: { width: 480, height: 720 }, hasTouch: true })
    await page.addInitScript(() => {
      let stoppedTracks = 0
      window.stoppedTracks = () => stoppedTracks
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: async () => ({
            getTracks: () => [
              {
                stop() {
                  stoppedTracks++
                },
              },
            ],
          }),
        },
      })
      window.MediaRecorder = class {
        static isTypeSupported(type) {
          return type.startsWith('audio/webm')
        }
        mimeType = 'audio/webm'
        state = 'inactive'
        start() {
          this.state = 'recording'
        }
        stop() {
          this.state = 'inactive'
          queueMicrotask(() => {
            this.ondataavailable(
              new MessageEvent('dataavailable', {
                data: new Blob(['audio'], { type: 'audio/webm' }),
              }),
            )
            this.onstop()
          })
        }
      }
    })
    const ws = await call('create_workspace', { title: 'Dictation fixtures' })
    await page.goto(origin + '/w/' + ws.id)
    await menuAction(page, '工作台菜单', '工作空间上下文')
    const dialog = page.getByRole('dialog')
    const field = dialog.getByRole('textbox', { name: '消息' })
    const start = dialog.getByRole('button', { name: '开始语音输入' })
    const stopRecording = dialog.getByRole('button', { name: '停止录音并转写' })
    const cancel = dialog.getByRole('button', { name: '取消语音输入' })
    let posts = 0
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/dictation')) {
        posts++
      }
    })
    await field.fill('前占位后')
    await field.evaluate((input) => input.setSelectionRange(1, 3))
    await start.click()
    await cancel.click()
    assert.equal(posts, 0)
    assert.equal(await field.inputValue(), '前占位后')
    await start.click()
    await stopRecording.click()
    await page.waitForFunction(
      () => document.querySelector('textarea[aria-label="消息"]')?.value === '前语音后',
    )
    assert.equal(await field.evaluate((input) => input.selectionStart), 3)
    await start.click()
    await stopRecording.click()
    await page.waitForFunction(
      () => document.querySelector('textarea[aria-label="消息"]')?.value === '前语音语音后',
    )
    await start.click()
    await stopRecording.click()
    await cancel.click()
    await start.waitFor()
    assert.equal(await field.inputValue(), '前语音语音后')
    assert.equal((await call('get_messages', { workspaceId: ws.id })).messages.length, 0)
    assert.ok((await page.evaluate(() => window.stoppedTracks())) >= 4)
  } finally {
    await browser.close()
  }
})

function pdfFixture() {
  const pages = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 460 500] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 460 500] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...['First live PDF page', 'Another live PDF page'].map((text) => {
      const commands = 'BT /F1 20 Tf 50 450 Td (' + text + ') Tj ET'
      return '<< /Length ' + commands.length + ' >>\nstream\n' + commands + '\nendstream'
    }),
  ]
  let output = '%PDF-1.4\n'
  const positions = pages.map((page, index) => {
    const offset = output.length
    output += index + 1 + ' 0 obj\n' + page + '\nendobj\n'
    return offset
  })
  return (
    output +
    'xref\n0 ' +
    (positions.length + 1) +
    '\n0000000000 65535 f \n' +
    positions.map((pos) => String(pos).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Root 1 0 R /Size ' +
    (positions.length + 1) +
    ' >>\nstartxref\n' +
    output.length +
    '\n%%EOF\n'
  )
}

test('live file browser previews formats, updates in place, and confines reads to mounted folders', async () => {
  await stop()
  const mount = join(dir, 'files')
  await mkdir(mount)
  await mkdir(join(mount, 'nested'))
  const external = join(dir, 'outside.txt')
  const mdPath = join(mount, 'nested', '文件 例子.md')
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aioAAAAASUVORK5CYII=',
    'base64',
  )
  await Promise.all([
    writeFile(external, 'PRIVATE outside mount'),
    writeFile(
      mdPath,
      '# Live version one\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n[Code](example.js)\n\n![Icon](icon.png)',
    ),
    writeFile(
      join(mount, 'nested/example.js'),
      'const message = "syntax highlight ' + 'x'.repeat(300) + '";',
    ),
    writeFile(
      join(mount, 'nested/index.html'),
      '<link rel="stylesheet" href="theme.css"><h1>Static preview</h1><script>window.unwanted=true</script>',
    ),
    writeFile(join(mount, 'nested/theme.css'), 'h1 { color: rgb(9, 83, 147) }'),
    writeFile(join(mount, 'nested/icon.png'), png),
    writeFile(join(mount, 'nested/example.pdf'), pdfFixture()),
    writeFile(join(mount, '.env'), 'TOKEN=secret'),
    writeFile(join(mount, 'private.key'), 'secret'),
    writeFile(join(mount, 'secrets.json'), '{"secret":true}'),
  ])
  await Promise.all([
    symlink(external, join(mount, 'linked.txt')),
    symlink(dir, join(mount, 'linked-dir')),
    link(external, join(mount, 'hard-linked.txt')),
  ])
  env.WORKPANE_FILE_ROOTS_JSON = JSON.stringify([
    { id: 'sample', label: 'Preview fixtures', path: mount },
  ])
  await start()
  const browserType = process.env.WORKPANE_FILE_BROWSER === 'webkit' ? webkit : chromium
  const browser = await browserType.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 460, height: 790 } })
    const mountedPath = '/files/sample/nested'
    assert.equal((await request('/files/_entry/sample', null, false)).status, 403)
    assert.equal((await request('/files/sample', null, true)).status, 403)
    await page.goto(origin + mountedPath)
    await page.getByRole('link', { name: '文件 例子.md Markdown' }).click()
    await page.getByRole('heading', { name: 'Live version one' }).waitFor()
    await page.getByRole('cell', { name: '2' }).waitFor()
    const img = page.getByRole('img', { name: 'Icon' })
    await img.waitFor()
    assert.equal(
      await img.evaluate((element) => element.complete && element.naturalWidth > 0),
      true,
    )
    await writeFile(mdPath, '# Live version two\n\n[Code](example.js)')
    await page.getByRole('heading', { name: 'Live version two' }).waitFor({ timeout: 7500 })
    await page.getByRole('link', { name: 'Code', exact: true }).click()
    await page.getByLabel('文件源码').getByText('const', { exact: true }).waitFor()
    assert.equal(await page.locator('.hljs-keyword').first().textContent(), 'const')
    const wrap = page.getByRole('button', { name: '自动换行' })
    const code = page.getByLabel('文件源码')
    const hasHorizontalScroll = () =>
      code.evaluate((element) => element.scrollWidth > element.clientWidth)
    assert.equal(await wrap.getAttribute('aria-pressed'), 'true')
    assert.equal(await hasHorizontalScroll(), false)
    await wrap.click()
    assert.equal(await hasHorizontalScroll(), true)
    await page.reload()
    await code.waitFor()
    assert.equal(await wrap.getAttribute('aria-pressed'), 'false')
    assert.equal(await hasHorizontalScroll(), true)
    await wrap.click()
    assert.equal(await hasHorizontalScroll(), false)
    await page.goto(origin + mountedPath + '/index.html')
    const preview = page.frameLocator('iframe')
    const heading = preview.getByRole('heading', { name: 'Static preview' })
    await heading.waitFor()
    assert.equal(
      await heading.evaluate((element) => getComputedStyle(element).color),
      'rgb(9, 83, 147)',
    )
    assert.equal(await heading.evaluate(() => window.unwanted), undefined)
    await page.getByRole('button', { name: '源码' }).click()
    await page.getByLabel('文件源码').waitFor()
    assert.match(await page.getByLabel('文件源码').textContent(), /window\.unwanted/)
    assert.equal(await wrap.getAttribute('aria-pressed'), 'true')
    await page.goto(origin + mountedPath + '/example.pdf')
    await page.getByLabel('PDF 第 1 页').waitFor()
    assert.ok(await page.getByLabel('PDF 第 1 页').evaluate((canvas) => canvas.width > 0))
    await page.getByRole('button', { name: '下一页' }).click()
    await page.getByLabel('PDF 第 2 页').waitFor()
    const range = await page.request.get(origin + '/files/_raw/sample/nested/example.pdf', {
      headers: { Range: 'bytes=0-7' },
    })
    assert.equal(range.status(), 206)
    assert.equal((await range.body()).toString(), '%PDF-1.4')
    for (const target of [
      '.env',
      'private.key',
      'secrets.json',
      'linked.txt',
      'linked-dir/outside.txt',
      'hard-linked.txt',
      'nested%2Fexample.js',
    ]) {
      const result = await page.request.get(origin + '/files/_entry/sample/' + target)
      assert.equal(result.status(), 404, target)
    }
    const ids = await mcp.listTools()
    assert.equal(
      ids.tools.some((tool) => /browse_files|read_local_file|file_browser/.test(tool.name)),
      false,
    )
  } finally {
    await browser.close()
  }
})

test('Organization tools validate workspace, folder cycles and lifecycle without replacing revisions', async () => {
  const scopedWorkspace = await call('create_workspace', { title: 'Organization regression' })
  const workspaceId = scopedWorkspace.id
  const scope = new Client({ name: 'scoped-organization-test', version: '1.0.0' })
  await scope.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--disable-warning=ExperimentalWarning', 'src/mcp.js'],
      env: { ...env, WORKPANE_MCP_WORKSPACE: workspaceId },
    }),
  )
  async function callScopedTool(name, args, errorPattern) {
    const result = await scope.callTool({ name, arguments: args })
    if (errorPattern) {
      assert.equal(result.isError, true)
      assert.match(result.content[0].text, errorPattern)
      return
    }
    assert.ok(!result.isError, result.content[0].text)
    return JSON.parse(result.content[0].text)
  }
  const op = (name, args, error) => callScopedTool(name, { workspaceId, ...args }, error)
  try {
    const { id: root } = await op('manage_folder', { action: 'create', name: 'Guides' })
    const { id: child } = await op('manage_folder', {
      action: 'create',
      name: 'Reference',
      parentId: root,
    })
    await op('manage_folder', { action: 'create', name: 'guides' }, /同名/)
    await op('manage_folder', { action: 'move', folderId: root, parentId: child }, /下级/)
    await callScopedTool('list_contents', { workspaceId: workspace.id }, /outside/)
    await callScopedTool('get_content', { contentId: release.id, excerpt: true }, /outside/)
    const doc = await op('publish_content', {
      title: 'Example',
      kind: 'markdown',
      folderId: child,
      entry: 'readme.md',
      files: [file('readme.md', '# Body unchanged')],
    })
    const other = await op('publish_content', {
      title: 'Second example',
      kind: 'markdown',
      entry: 'readme.md',
      files: [file('readme.md', '# Second')],
    })
    let moved = await op('update_content', { contentId: doc.id, title: 'Updated title' })
    assert.equal(moved.createdAt, doc.createdAt)
    assert.equal(moved.revisionId, doc.revisionId)
    const search = await op('list_contents', {
      search: 'UPDATED',
      sortBy: 'name',
      sortDirection: 'asc',
    })
    assert.deepEqual(
      search.content.map((item) => item.path),
      [['Guides', 'Reference']],
    )
    assert.deepEqual(
      (await op('list_contents', { folderId: null })).content.map((item) => item.id),
      [other.id],
    )
    assert.notEqual((await op('list_contents', { limit: 1 })).nextOffset, null)
    await op('manage_folder', { action: 'delete', folderId: child }, /非空/)
    await op('update_workspace', { homeContentId: doc.id })
    await op('set_content_lifecycle', { contentId: doc.id, action: 'archive' }, /主页/)
    await op('set_content_lifecycle', { contentId: doc.id, action: 'archive', clearHome: true })
    assert.equal((await op('get_workspace', {})).homeContentId, null)
    assert.deepEqual((await op('list_contents', { search: 'Updated' })).content, [])
    assert.equal(
      (
        await callScopedTool('get_content', {
          contentId: doc.id,
          revisionId: doc.revisionId,
          excerpt: true,
        })
      ).text,
      '# Body unchanged',
    )
    await op('set_content_lifecycle', { contentId: doc.id, action: 'trash' })
    const trash = await callScopedTool('get_content', {
      contentId: doc.id,
      revisionId: doc.revisionId,
      excerpt: true,
    })
    assert.equal(trash.status, 'trashed')
    assert.equal(trash.text, undefined)
    await op('manage_folder', { action: 'delete', folderId: child })
    moved = await op('set_content_lifecycle', { contentId: doc.id, action: 'restore' })
    assert.equal(moved.restoredToRoot, true)
    assert.equal(moved.folderId, null)
    assert.equal(moved.revisionId, doc.revisionId)
  } finally {
    await scope.close()
  }
})
