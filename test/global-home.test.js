import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium, webkit } from '@playwright/test'
import { openStore } from '../src/store.js'
import { openTaskStore } from '../src/tasks/store.js'

const engine = process.env.WORKPANE_HOME_BROWSER === 'webkit' ? webkit : chromium
const local = (at) => ({ local: new Date(at).toISOString().slice(0, 19), zone: 'UTC' })

test(
  'Global Home uses live browser scopes, preserves the workbench and exposes honest PWA help',
  { timeout: 60000 },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'workpane-home-'))
    const content = openStore(directory)
    const active = content.createWorkspace({ title: '独立空间 · 日常协调' })
    const archived = content.createWorkspace({ title: '归档空间 · 不出现在首页' })
    const hidden = content.createWorkspace({ title: '隐藏测试空间' })
    const hiddenDoc = content.publish({
      workspaceId: hidden.id,
      title: '隐藏测试主页',
      kind: 'markdown',
      entry: 'hidden.md',
      files: [{ path: 'hidden.md', data: '# 隐藏测试主页' }],
    })
    content.updateWorkspace({ workspaceId: hidden.id, homeContentId: hiddenDoc.id })

    const artifact = {
      format: 'workpane.experience/1',
      metadata: { title: '合成互动页面' },
      program:
        'root = Col([Title("合成互动页面"), edit])\nedit = Input($note, "核对备注")\n$note = "初始值"',
      stateSchema: {
        version: 1,
        fields: [
          {
            id: 'note',
            type: 'string',
            nullable: false,
            initial: '初始值',
            meaning: '备注',
            scope: 'workspace',
          },
        ],
      },
      designBrief: {
        readerGoal: '核对备注',
        consequence: '保留现场记录',
        firstScreen: '备注与标题',
      },
    }
    const experience = (operation, input) =>
      content.experience.execute(hidden.id, 'fixture', operation, {
        requestId: randomUUID(),
        ...input,
      })
    let draft = await experience('experience-draft', { artifact })
    const atDraft = () => ({ draftId: draft.draftId, expectedVersion: draft.draftVersion })
    const reflection =
      'This synthetic fixture exercises shell navigation with an actual editable Experience control.'
    draft = await experience('experience-review', {
      ...atDraft(),
      sourceHash: draft.sourceHash,
      reviews: draft.challenges.map(({ scope }) => ({ scope, reflection })),
    })
    draft = await experience('experience-review', {
      ...atDraft(),
      sourceHash: draft.sourceHash,
      scope: 'final',
      reflection,
      previewEvidence: { sourceHash: draft.sourceHash, viewport: 390, observed: reflection },
    })
    const interactive = await experience('experience-commit', atDraft())

    content.updateWorkspace({ workspaceId: archived.id, icon: { kind: 'emoji', value: '🏠' } })
    content.changeWorkspaceStatus({ workspaceId: archived.id, action: 'archive' })
    const pageText =
      '# 固定版交接\n\n' +
      Array.from(
        { length: 58 },
        (_, i) => '第 ' + (i + 1) + ' 段，用于核对窗格滚动和回到原处。',
      ).join('\n\n')
    const old = content.publish({
      workspaceId: active.id,
      title: '交接文档',
      kind: 'markdown',
      entry: 'doc.md',
      files: [{ path: 'doc.md', data: pageText }],
    })
    content.publish({
      workspaceId: active.id,
      contentId: old.id,
      expectedRevision: old.revisionId,
      title: '交接文档',
      kind: 'markdown',
      entry: 'doc.md',
      files: [{ path: 'doc.md', data: '# 新版交接' }],
    })
    content.updateWorkspace({
      workspaceId: active.id,
      homeContentId: old.id,
      icon: { kind: 'preset', value: 'mountain' },
    })
    const now = Date.now()
    let clock = now - 120000
    const store = openTaskStore(directory, {
      workspace: (id) => content.getWorkspace(id, 0),
      validateReference: () => {},
      now: () => clock,
    })
    const owner = { id: 'loopback', verified: false }
    const waiting = store.writeTask(
      owner,
      {
        workspaceId: active.id,
        title: '确认周五的交接时间',
        state: 'waiting_user',
        requestId: randomUUID(),
      },
      'create',
    )
    const late = store.writeTask(
      owner,
      {
        title: '核对已经收到的材料及退回需要重新签字的说明',
        requestId: randomUUID(),
        due: { type: 'date', date: '2001-01-01', zone: 'UTC' },
      },
      'create',
    )
    store.writeTask(
      { id: 'unrelated-user', verified: false },
      { title: '另一身份的私有事项', requestId: randomUUID() },
      'create',
    )
    store.writeTask(
      owner,
      {
        workspaceId: hidden.id,
        title: '隐藏测试任务',
        state: 'waiting_user',
        requestId: randomUUID(),
      },
      'create',
    )
    for (const [title, at] of [
      ['隐藏测试通知', now - 60000],
      ['隐藏测试提醒', now + 1800000],
    ]) {
      store.writeReminder(owner, {
        taskId: null,
        workspaceId: hidden.id,
        requestId: randomUUID(),
        schedule: { title, when: local(at), level: 'information' },
      })
    }

    const reminder = (title, at, recurrence) =>
      store.writeReminder(owner, {
        taskId: null,
        workspaceId: active.id,
        requestId: randomUUID(),
        schedule: {
          title,
          when: local(at),
          level: 'information',
          ...(recurrence && { recurrence }),
        },
      })
    reminder('确认预约已进入可办理时段', now - 60000)
    const paused = reminder('已暂停的计划', now + 300000, { frequency: 'daily' })
    store.writeReminder(owner, {
      id: paused.id,
      action: 'pause',
      expectedVersion: paused.version,
      requestId: randomUUID(),
    })
    const next = reminder('出发前检查交通', now + 3600000)
    reminder('当天稍后的提醒', now + 7200000)
    clock = now
    store.materialize(false)
    const notice = store.listCenter(owner, { workspace: active.id, view: 'inbox' }).history[0]
    store.close()
    content.close()

    const probe = createServer().listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const origin = 'http://127.0.0.1:' + probe.address().port
    probe.close()
    await once(probe, 'close')
    const token = randomUUID()
    const server = spawn(
      process.execPath,
      ['--disable-warning=ExperimentalWarning', 'src/server.js'],
      {
        env: {
          PATH: process.env.PATH,
          WORKPANE_TOKEN: token,
          WORKPANE_DATA_DIR: directory,
          WORKPANE_LOCAL_ORIGIN: origin,
          WORKPANE_PUSH_DISABLED: 'true',
          WORKPANE_WEB_HIDDEN_WORKSPACES: hidden.id,
        },
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    )
    t.after(async () => {
      if (server.exitCode === null && server.signalCode === null) {
        const ended = once(server, 'exit')
        server.kill()
        await ended
      }
      await rm(directory, { recursive: true, force: true })
    })
    await Promise.race([
      new Promise((resolve) =>
        server.stdout.on('data', (chunk) => {
          if (chunk.includes('Workpane ready')) {
            resolve()
          }
        }),
      ),
      once(server, 'exit').then(() => {
        throw new Error('Fixture process exited')
      }),
    ])
    const browser = await engine.launch()
    const dark = engine === webkit
    const output = process.env.WORKPANE_HOME_ARTIFACTS
    if (output) {
      await mkdir(output, { recursive: true })
    }
    const context = await browser.newContext({
      viewport: { width: 393, height: dark ? 480 : 760 },
      hasTouch: true,
      colorScheme: dark ? 'dark' : 'light',
      reducedMotion: dark ? 'reduce' : 'no-preference',
      timezoneId: 'America/Los_Angeles',
      ...(output && { recordVideo: { dir: output, size: { width: 393, height: 760 } } }),
    })
    if (output) {
      await context.tracing.start({ screenshots: true, snapshots: true, sources: false })
    }
    t.after(async () => {
      try {
        if (output) {
          await context.tracing.stop({ path: join(output, 'home-trace.zip') })
        }
      } finally {
        await context.close()
        await browser.close()
      }
    })
    const page = await context.newPage()
    page.setDefaultTimeout(7000)
    await page.addInitScript(() => {
      if (location.search.includes('install-fixture')) {
        Object.defineProperty(navigator, 'userAgent', {
          get: () => 'Mozilla/5.0 (iPhone) Version/18.0 Mobile/15E148 Safari/604.1',
        })
        if (location.search.includes('installed')) {
          Object.defineProperty(navigator, 'standalone', { get: () => true })
        }
      }
    })
    await page.goto(origin + '/?install-fixture')
    const home = page.locator('.global-home')
    const nav = () => page.getByRole('navigation', { name: '工作台导航' })
    const homeNav = (name) => nav().getByRole('link', { name, exact: true })
    await home.getByRole('heading', { name: '首页' }).waitFor()
    assert.equal(new URL(page.url()).pathname, '/')
    assert.equal(await homeNav('首页').getAttribute('aria-current'), 'page')
    await home.getByRole('link', { name: /确认周五/ }).waitFor()
    await home.getByRole('link', { name: /出发前检查交通/ }).waitFor()
    await home.getByRole('link', { name: active.title }).waitFor()
    await home.getByRole('link', { name: active.title }).locator('.lucide-mountain').waitFor()
    await home.getByRole('link', { name: /确认预约/ }).waitFor()
    assert.equal(
      await home.getByText(/已暂停的计划|当天稍后|另一身份|归档空间|隐藏测试/).count(),
      0,
    )
    const browse = async (path) =>
      page.evaluate(async (path) => {
        const response = await fetch(path, { headers: { 'X-Workpane-UI': 'tasks' } })
        if (!response.ok) {
          throw Error(response.status)
        }
        return response.json()
      }, path)
    assert.deepEqual(await browse('/api/workspaces?q=' + encodeURIComponent('隐藏测试')), [])
    assert.ok(
      !(await browse('/api/browser/task-workspaces')).items.some((space) => space.id === hidden.id),
    )
    const scopePage = await context.newPage()
    try {
      for (const [path, title] of [
        ['tasks', '任务范围'],
        ['notifications', '通知范围'],
      ]) {
        await scopePage.goto(origin + '/' + path + '?workspace=' + active.id)
        await scopePage.getByRole('button', { name: '选择工作空间范围' }).click()
        const picker = scopePage.getByRole('dialog', { name: title, exact: true })
        const selected = picker.getByRole('button', { name: new RegExp(active.title) })
        await selected.locator('.lucide-mountain').waitFor()
        assert.equal(await selected.getAttribute('aria-pressed'), 'true')
        assert.equal(await selected.locator('.scope-check svg').count(), 1)
        assert.equal(
          await picker.getByRole('button', { name: new RegExp(archived.title) }).count(),
          0,
        )
        if (output) {
          await picker.screenshot({ path: join(output, path + '-scope.png') })
        }
        const search = picker.getByRole('searchbox', { name: '搜索工作空间' })
        await search.fill(archived.title)
        const archivedRow = picker.getByRole('button', { name: new RegExp(archived.title) })
        assert.equal(await archivedRow.locator('.workspace-emoji').textContent(), '🏠')
        await archivedRow.click()
        assert.equal(new URL(scopePage.url()).searchParams.get('workspace'), archived.id)
      }
    } finally {
      await scopePage.close()
    }
    assert.ok(
      !(await browse('/api/browser/tasks?view=all')).items.some(
        (task) => task.workspaceId === hidden.id,
      ),
    )
    assert.ok(!(await browse('/api/browser/task-scope-counts'))[hidden.id])
    assert.ok(
      !(await browse('/api/browser/notifications')).history.some(
        (notice) => notice.workspaceId === hidden.id,
      ),
    )
    assert.equal(
      (await browse('/api/browser/tasks?workspace=' + hidden.id)).items[0].title,
      '隐藏测试任务',
    )
    const nativeList = await fetch(origin + '/api/workspaces?q=' + encodeURIComponent('隐藏测试'), {
      headers: { authorization: 'Bearer ' + token },
    })
    assert.equal((await nativeList.json())[0].id, hidden.id)

    assert.match(await home.getByRole('link', { name: /已经收到的材料/ }).innerText(), /逾期/)
    for (const [width, height] of [
      [360, 640],
      [390, 480],
      [480, 320],
      [680, 500],
      [1024, 768],
    ]) {
      await page.setViewportSize({ width, height })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      const navBox = await homeNav('首页').boundingBox()
      assert.ok(navBox.width >= 44 && navBox.height >= 44)
    }
    await page.setViewportSize({ width: 393, height: dark ? 480 : 760 })
    if (output) {
      await page.screenshot({ path: join(output, 'global-home.png'), fullPage: true })
    }
    await page.evaluate(() => {
      window.homeContinuity = 'same-document'
    })
    const taskLink = home.getByRole('link', { name: /确认周五/ })
    await taskLink.focus()
    await page.keyboard.press('Enter')
    const taskDetails = page.getByRole('dialog', { name: '任务详情' })
    await taskDetails.waitFor()
    assert.equal(new URL(page.url()).searchParams.get('task'), waiting.id)
    await page.goBack()
    await taskLink.waitFor()
    assert.equal(await taskLink.evaluate((el) => el === document.activeElement), true)
    await page.goForward()
    await taskDetails.waitFor()
    await taskDetails.getByRole('button', { name: '完成任务', exact: true }).click()
    await taskDetails.getByRole('button', { name: '重新打开' }).waitFor()
    await taskDetails.getByRole('button', { name: '关闭', exact: true }).click()
    await homeNav('首页').click()
    await taskLink.waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => window.homeContinuity), 'same-document')

    await home.getByRole('link', { name: /出发前检查交通/ }).click()
    const plan = page.getByRole('dialog', { name: '提醒详情' })
    await plan.waitFor()
    assert.equal(new URL(page.url()).searchParams.get('plan'), next.id)
    await plan.getByRole('button', { name: '删除提醒' }).click()
    await plan.getByRole('button', { name: '确认删除' }).click()
    await plan.waitFor({ state: 'hidden' })
    await homeNav('首页').click()
    await home.getByRole('link', { name: /当天稍后的提醒/ }).waitFor()

    await home.getByRole('link', { name: /确认预约/ }).click()
    await page.getByRole('dialog', { name: '通知详情' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('notice'), notice.id)
    await page
      .getByRole('dialog', { name: '通知详情' })
      .getByRole('button', { name: '关闭', exact: true })
      .click()
    await homeNav('首页').click()
    await home.getByRole('link', { name: /确认预约/ }).waitFor({ state: 'hidden' })

    await homeNav('工作空间').click()
    await page.getByRole('heading', { name: '所有工作空间' }).waitFor()
    const workspaceRow = page.getByRole('button', { name: active.title, exact: true })
    const rowIcon = page.getByRole('button', {
      name: '设置工作空间图标 ' + active.title,
      exact: true,
    })
    await rowIcon.locator('.lucide-mountain').waitFor()
    await rowIcon.click()
    const iconEditor = page.getByRole('dialog', { name: '工作空间图标' })
    await iconEditor.waitFor()
    assert.equal(new URL(page.url()).pathname, '/workspaces')
    assert.equal(
      await iconEditor.getByRole('radio', { name: '山峰', exact: true }).isChecked(),
      true,
    )
    await iconEditor.getByRole('radio', { name: '自选 Emoji' }).check()
    await iconEditor.getByRole('textbox', { name: 'Emoji', exact: true }).fill('🎿🎿')
    assert.equal(await iconEditor.getByRole('button', { name: '保存图标' }).isDisabled(), true)
    await iconEditor.getByRole('textbox', { name: 'Emoji', exact: true }).fill('🎿')
    const savedIcon = page.waitForResponse(
      (response) => response.url().endsWith('/api/organization/workspace') && response.ok(),
    )
    await iconEditor.getByRole('button', { name: '保存图标' }).click()
    const updated = await (await savedIcon).json()
    assert.equal(updated.homeContentId, old.id)
    assert.deepEqual(updated.icon, { kind: 'emoji', value: '🎿' })
    await iconEditor.waitFor({ state: 'hidden' })
    await rowIcon.locator('.workspace-emoji').getByText('🎿').waitFor()
    assert.equal(await rowIcon.evaluate((el) => document.activeElement === el), true)
    assert.equal(new URL(page.url()).pathname, '/workspaces')
    await homeNav('首页').click()
    await home
      .getByRole('link', { name: active.title })
      .locator('.workspace-emoji')
      .getByText('🎿')
      .waitFor()
    await home.getByRole('link', { name: '浏览全部' }).click()
    await rowIcon.locator('.workspace-emoji').getByText('🎿').waitFor()
    await workspaceRow.click()
    await page.getByRole('button', { name: '工作空间主页', exact: true }).click()
    await page.getByRole('heading', { name: '新版交接' }).waitFor()
    await page.getByRole('button', { name: '工作台菜单' }).click()
    await page.getByRole('menuitem', { name: '设置工作空间图标' }).click()
    assert.equal(
      await iconEditor.getByRole('textbox', { name: 'Emoji', exact: true }).inputValue(),
      '🎿',
    )
    await iconEditor.getByRole('button', { name: '取消', exact: true }).click()
    await page.goto(
      origin + '/w/' + active.id + '?content=' + old.id + '&revision=' + old.revisionId,
    )
    await page.getByRole('heading', { name: '固定版交接' }).waitFor()
    await page.getByRole('button', { name: '工作台菜单', exact: true }).click()
    await page.getByRole('menuitem', { name: '上下双窗格', exact: true }).click()
    const splitter = page.getByRole('separator', { name: '调整窗格比例' })
    await splitter.press('ArrowDown')
    const ratio = await splitter.getAttribute('aria-valuenow')
    const pane = page.getByRole('region', { name: '窗格 1' }).locator('.pane-body')
    await pane.evaluate((el) => (el.scrollTop = 500))
    const position = await pane.evaluate((el) => el.scrollTop)
    assert.ok(position > 0)
    await homeNav('首页').click()
    await home.getByRole('heading', { name: '首页' }).waitFor()
    await page.goBack()
    await page.getByRole('heading', { name: '固定版交接' }).waitFor()
    assert.equal(await splitter.getAttribute('aria-valuenow'), ratio)
    assert.equal(await pane.evaluate((el) => el.scrollTop), position)
    assert.equal(await homeNav('首页').evaluate((el) => document.activeElement === el), true)
    await page.reload()
    await page.getByRole('heading', { name: '固定版交接' }).waitFor()

    await page.goto(origin + '/?install-fixture')
    await page.getByText('添加到主屏幕', { exact: true }).click()
    await page.getByText(/在 Safari 的分享菜单/).waitFor()
    if (output) {
      await page.screenshot({ path: join(output, 'install-help.png'), fullPage: true })
    }
    const ready = await page.evaluate(async () =>
      Boolean((await navigator.serviceWorker.ready).active),
    )
    assert.equal(ready, true)
    await context.setOffline(true)
    await page.getByText(/离线。已载入/).waitFor()
    await context.setOffline(false)
    await page.getByText(/离线。已载入/).waitFor({ state: 'hidden' })
    await page.goto(origin + '/?install-fixture&installed')
    assert.equal(await page.getByText('添加到主屏幕', { exact: true }).count(), 0)
    await page.goto(origin + '/')
    assert.equal(await home.getByRole('button', { name: '安装 Workpane' }).count(), 0)
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true })
      event.prompt = async () => {
        window.installPromptOpened = true
      }
      window.dispatchEvent(event)
    })
    await home.getByRole('button', { name: '安装 Workpane' }).click()
    assert.equal(await page.evaluate(() => window.installPromptOpened), true)
    await home.getByRole('button', { name: '安装 Workpane' }).waitFor({ state: 'hidden' })

    await page.addInitScript(() => {
      if (!location.search.includes('error-fixture')) {
        return
      }
      const fetchActual = window.fetch.bind(window)
      window.fetch = (request, options) => {
        const url = new URL(String(request), location.href)
        if (url.pathname !== '/api/browser/tasks') {
          return fetchActual(request, options)
        }
        return Promise.resolve(
          new Response(
            JSON.stringify(
              window.homeRecovered
                ? { items: [], hasMore: false, selected: null }
                : { error: '合成首页读取失败' },
            ),
            {
              status: window.homeRecovered ? 200 : 503,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        )
      }
    })
    await page.goto(origin + '/?error-fixture')
    await home.getByText('合成首页读取失败', { exact: true }).waitFor()
    await page.evaluate(() => {
      window.homeRecovered = true
    })
    await home.getByRole('region', { name: '待关注' }).getByRole('button', { name: '重试' }).click()
    await home.getByText('暂无待关注任务。', { exact: true }).waitFor()
    await page.goto(origin + '/tasks?task=' + late.id)
    await taskDetails.waitFor()
    await taskDetails.getByRole('button', { name: '关闭', exact: true }).click()

    await homeNav('设置').click()
    assert.equal(new URL(page.url()).pathname, '/settings')
    const appearance = page.getByRole('region', { name: '外观', exact: true })
    assert.equal(
      await appearance.getByRole('radio', { name: '梅紫', exact: true }).isChecked(),
      true,
    )
    await appearance.getByRole('radio', { name: '海蓝', exact: true }).check()
    const expected = dark ? 'rgb(20, 31, 42)' : 'rgb(238, 244, 248)'
    const canvas = (selector) =>
      page.locator(selector).evaluate((node) => getComputedStyle(node).backgroundColor)
    assert.equal(await canvas('.settings-page'), expected)
    await page.reload()
    assert.equal(
      await appearance.getByRole('radio', { name: '海蓝', exact: true }).isChecked(),
      true,
    )
    assert.equal(await canvas('.settings-page'), expected)
    await homeNav('首页').click()
    assert.equal(await canvas('.global-home'), expected)
    await page.goBack()
    await appearance.getByRole('radio', { name: '梅紫', exact: true }).check()

    await page.goto(origin + '/w/' + hidden.id)
    await page.getByRole('heading', { name: '隐藏测试主页', exact: true }).waitFor()

    const interactiveUrl = origin + interactive.link
    await page.goto(interactiveUrl)
    const input = page.locator('.experience-document input').first()
    await input.fill('未保存的备注')
    for (const [label, path] of [
      ['任务', '/tasks'],
      ['通知', '/notifications'],
    ]) {
      await homeNav(label).click()
      assert.equal(new URL(page.url()).pathname, path)
      await page.getByRole('heading', { name: label, exact: true }).waitFor()
      assert.equal(await input.isVisible(), false, 'Inactive Experience must not paint on ' + path)
      assert.equal(await input.count(), 1, 'Keep the Experience mounted for the return trip')
    }
    await page.goBack()
    assert.equal(new URL(page.url()).pathname, '/tasks')
    assert.equal(await input.isVisible(), false)
    await page.goBack()
    await input.waitFor()
    assert.equal(await input.inputValue(), '未保存的备注')
    assert.equal(page.url(), interactiveUrl)

    const reloaded = page.waitForEvent('load')
    await nav().getByRole('button', { name: '刷新页面', exact: true }).click()
    await reloaded
    assert.equal(page.url(), interactiveUrl)
    assert.equal(
      await page.evaluate(() => performance.getEntriesByType('navigation')[0].type),
      'reload',
    )
    await input.waitFor()
    assert.equal(await input.inputValue(), '初始值')

    const destinations = [
      ['首页', '/'],
      ['工作空间', '/workspaces'],
      ['任务', '/tasks'],
      ['通知', '/notifications'],
      ['工作空间', '/w/' + active.id],
      ['设置', '/settings'],
    ]
    for (const width of [320, 360, 393, 1024]) {
      await page.setViewportSize({ width, height: 670 })
      let baseline
      for (const [current, path] of destinations) {
        await page.goto(origin + path)
        const tabs = nav().getByRole('link')
        await tabs.nth(4).waitFor()
        assert.deepEqual(
          await tabs.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label'))),
          ['首页', '工作空间', '任务', '通知', '设置'],
        )
        assert.deepEqual(
          (await tabs.allTextContents()).map((text) => text.trim()),
          ['', '', '', '', ''],
        )
        const glyphs = ['house', 'layers', 'list-todo', 'bell', 'settings']
        assert.ok(
          await tabs.evaluateAll(
            (items, icons) =>
              items.every((item, index) => item.querySelector('svg.lucide-' + icons[index])),
            glyphs,
          ),
        )
        assert.equal(await homeNav(current).getAttribute('aria-current'), 'page')
        const geometry = await tabs.evaluateAll((all) =>
          all.map((tab) => {
            const { x, y, width, height } = tab.getBoundingClientRect()
            return { x, y, width, height }
          }),
        )
        assert.ok(geometry.every(({ width, height }) => width >= 44 && height >= 44))
        const refresh = await nav()
          .getByRole('button', { name: '刷新页面', exact: true })
          .boundingBox()
        assert.ok(
          refresh.width >= 44 && refresh.height >= 44 && refresh.x + refresh.width <= width,
          JSON.stringify({ width, path, refresh }),
        )
        assert.ok(refresh.x >= geometry[4].x + geometry[4].width && refresh.y === geometry[4].y)
        geometry.push(refresh)
        if (baseline) {
          assert.deepEqual(geometry, baseline)
        } else {
          baseline = geometry
        }
        if (path.startsWith('/w/')) {
          const actions = page.getByRole('button', { name: '工作台菜单' })
          await actions.waitFor()
          const button = await actions.boundingBox()
          assert.equal(button.y, geometry[0].y)
          assert.ok(button.width >= 44 && button.x + button.width <= width)
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
          await actions.click()
          await page.getByRole('menuitem', { name: '切换工作空间' }).waitFor()
          await page.keyboard.press('Escape')
        }
      }
    }
  },
)
