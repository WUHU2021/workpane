import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium, webkit } from '@playwright/test'

async function openSlowNotificationSettings(page) {
  await page.evaluate(() => {
    const original = window.fetch
    window.fetch = async (resource, options) => {
      if (new URL(resource, location.href).pathname === '/api/browser/task-settings') {
        await new Promise((resolve) => setTimeout(resolve, 1300))
      }
      return original(resource, options)
    }
    window.restoreSettingsFetch = () => {
      window.fetch = original
    }
  })
  try {
    await page.getByRole('link', { name: '设置', exact: true }).click()
    const panel = page.getByRole('region', { name: '通知', exact: true })
    await panel.locator('.loading-placeholder[data-visible]').waitFor()
    assert.equal(await panel.getByText('免打扰', { exact: true }).count(), 0)
    await panel.getByText('免打扰', { exact: true }).waitFor()
    return panel
  } finally {
    await page.evaluate(() => window.restoreSettingsFetch())
  }
}

async function openDelayedDetail(page, trigger, title, loaded) {
  await page.evaluate(() => {
    const original = window.fetch
    window.fetch = async (input, options) => {
      const url = new URL(input, location.href)
      if (url.searchParams.has('selected') || url.pathname === '/api/browser/reminders/item') {
        await new Promise((resolve) => setTimeout(resolve, 1500))
      }
      return original(input, options)
    }
    window.restoreDetailFetch = () => {
      window.fetch = original
    }
  })
  const dialog = page.getByRole('dialog', { name: title, exact: true })
  try {
    await trigger.click()
    const skeleton = dialog.locator('.loading-placeholder[data-visible]')
    await skeleton.waitFor({ timeout: 1200 })
    assert.equal(await skeleton.locator('[role="status"]').textContent(), '正在载入' + title + '…')
    assert.equal(await dialog.getByRole('button', { name: '关闭', exact: true }).isEnabled(), true)
    assert.equal(await loaded(dialog).count(), 0)
    assert.equal(
      await skeleton
        .locator('.loading-shapes i')
        .first()
        .evaluate((el) => getComputedStyle(el).animationName),
      'workpane-sweep',
    )
    const panel = await dialog.elementHandle()
    await loaded(dialog).waitFor()
    assert.equal(await panel.evaluate((el) => el.isConnected), true)
    assert.equal(await skeleton.count(), 0)
  } finally {
    await page.evaluate(() => window.restoreDetailFetch())
  }
}
test(
  'Standalone mobile task portal, idempotent failure recovery, reminders, PWA and restart',
  { timeout: 60_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'workpane-task-browser-'))
    const probe = createServer()
    probe.listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const origin = 'http://127.0.0.1:' + probe.address().port
    probe.close()
    await once(probe, 'close')
    const token = randomUUID()
    const env = {
      PATH: process.env.PATH,
      WORKPANE_TOKEN: token,
      WORKPANE_DATA_DIR: dir,
      WORKPANE_LOCAL_ORIGIN: origin,
    }
    let server
    async function stop() {
      if (!server || server.exitCode !== null || server.signalCode !== null) {
        return
      }
      const exit = once(server, 'exit')
      server.kill()
      const timeout = setTimeout(() => server.kill('SIGKILL'), 1800)
      try {
        await exit
      } finally {
        clearTimeout(timeout)
      }
    }
    async function start() {
      server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      await Promise.race([
        new Promise((resolve) =>
          server.stdout.on('data', (chunk) => {
            if (chunk.toString().includes('Workpane ready')) {
              resolve()
            }
          }),
        ),
        once(server, 'exit').then(([code]) => {
          throw new Error('Workpane exited ' + code)
        }),
      ])
    }
    t.after(async () => {
      await stop()
      await rm(dir, { recursive: true, force: true })
    })
    await start()
    const manifest = await fetch(origin + '/manifest.webmanifest')
    assert.equal(manifest.headers.get('content-type'), 'application/manifest+json')
    const installed = await manifest.json()
    assert.deepEqual([installed.id, installed.start_url, installed.scope], ['/', '/', '/'])
    assert.equal(
      (
        await fetch(origin + '/api/browser/tasks', {
          headers: { authorization: 'Bearer ' + token },
        })
      ).status,
      403,
    )
    const workspaceRes = await fetch(origin + '/api/workspaces', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ title: 'Stage One Fixture' }),
    })
    assert.equal(workspaceRes.status, 201)
    const { id } = await workspaceRes.json()
    const engine = process.env.WORKPANE_TASK_BROWSER === 'webkit' ? webkit : chromium
    const evidence = process.env.WORKPANE_UX_ARTIFACTS
    const capture = (target, name) =>
      evidence && target.screenshot({ path: join(evidence, name + '.png') })
    const browser = await engine.launch()
    t.after(() => browser.close())
    const page = await browser.newPage({
      viewport: { width: 393, height: 720 },
      hasTouch: true,
      timezoneId: 'UTC',
    })
    page.setDefaultTimeout(10000)
    await page.addInitScript(() => {
      window.workerUpdateChecks = []
      const updateWorker = ServiceWorkerRegistration.prototype.update
      ServiceWorkerRegistration.prototype.update = function () {
        const check = { cache: this.updateViaCache, finished: false }
        window.workerUpdateChecks.push(check)
        return updateWorker.call(this).finally(() => {
          check.finished = true
        })
      }
      const fetchActual = window.fetch.bind(window)
      let dropped = false
      window.fetch = async (input, options) => {
        const response = await fetchActual(input, options)
        if (
          !dropped &&
          String(input).endsWith('/api/browser/tasks/create') &&
          options.body.includes('Lost reply')
        ) {
          dropped = true
          if (response.ok) {
            throw new TypeError('Failed to fetch')
          }
        }
        return response
      }
    })
    await page.goto(origin + '/tasks')
    await page.getByRole('heading', { name: '任务', exact: true }).waitFor()
    await page.waitForFunction(
      async () => Boolean((await navigator.serviceWorker.getRegistration())?.active),
      null,
      { timeout: 10000 },
    )
    assert.ok(
      await page.evaluate(async () =>
        (await navigator.serviceWorker.ready).active.scriptURL.endsWith('/push-sw.js'),
      ),
    )
    await page.waitForFunction(() => window.workerUpdateChecks.some((check) => check.finished))
    const firstChecks = await page.evaluate(() => {
      const delegate = document.visibilityState
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
      const count = window.workerUpdateChecks.length
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: delegate })
      document.dispatchEvent(new Event('visibilitychange'))
      delete document.visibilityState
      return count
    })
    await page.waitForFunction(
      (count) =>
        window.workerUpdateChecks
          .slice(count)
          .some((check) => check.finished && check.cache === 'none'),
      firstChecks,
    )
    await page.getByRole('button', { name: '快速添加任务' }).click()
    await page.getByLabel('任务标题').fill('Lost reply personal task')
    await page.getByRole('button', { name: '添加任务', exact: true }).click()
    await page.getByText('网络连接中断。草稿已保留，恢复连接后可重试。').waitFor()
    assert.equal(await page.getByLabel('任务标题').inputValue(), 'Lost reply personal task')
    await page.getByRole('button', { name: '添加任务', exact: true }).click()
    const personal = page.getByRole('button', { name: 'Lost reply personal task', exact: true })
    await personal.waitFor()
    assert.equal(await personal.count(), 1)
    await page.getByRole('button', { name: '完成 Lost reply personal task', exact: true }).click()
    await page.getByRole('button', { name: '已完成', exact: true }).click()
    await personal.waitFor()
    await page.getByRole('button', { name: '撤销完成', exact: true }).click()
    await personal.waitFor({ state: 'hidden' })
    await page.goto(origin + '/tasks?workspace=' + id)
    await page
      .getByRole('button', { name: '选择工作空间范围' })
      .filter({ hasText: 'Stage One Fixture' })
      .waitFor()
    await page.getByRole('button', { name: '快速添加任务' }).click()
    await page.getByLabel('任务标题').fill('Workspace fixture task')
    await page.getByRole('button', { name: '添加任务', exact: true }).focus()
    await page.keyboard.press('Enter')
    await openDelayedDetail(
      page,
      page.getByRole('button', { name: 'Workspace fixture task', exact: true }),
      '任务详情',
      (dialog) => dialog.getByRole('link', { name: '关联提醒', exact: true }),
    )
    const task = new URL(page.url()).searchParams.get('task')
    await page.getByRole('link', { name: '关联提醒' }).click()
    await page.getByRole('button', { name: '新建关联提醒' }).click()
    await page.getByLabel('提醒内容').fill('Future test reminder')
    await page.getByRole('button', { name: '保存提醒' }).click()
    await page.getByText('提醒已保存。').waitFor()
    await page.getByRole('link', { name: '返回任务', exact: true }).click()
    await page.getByRole('dialog', { name: '任务详情' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('workspace'), id)
    await page
      .getByRole('dialog', { name: '任务详情' })
      .getByRole('button', { name: '关闭', exact: true })
      .click()
    await page.getByRole('link', { name: /下一条提醒.*Future test reminder/ }).waitFor()
    const calmRow = page.locator('.task-row-main').filter({ hasText: 'Workspace fixture task' })
    assert.ok((await calmRow.boundingBox()).height >= 68)
    const completionTarget = calmRow.getByRole('button', { name: '完成 Workspace fixture task' })
    const completionSize = await completionTarget.boundingBox()
    assert.ok(completionSize.width >= 44 && completionSize.height >= 44)
    await page.goto(origin + '/tasks?task=' + task)
    await page.getByRole('button', { name: '添加备注', exact: true }).click()
    await page.getByLabel('追加备注').fill('合成备注，保留原始证据')
    await page.getByRole('button', { name: '完成并保存备注' }).click()
    await page.getByText('合成备注，保留原始证据', { exact: true }).waitFor()
    await page.getByRole('link', { name: '关联提醒' }).click()
    await page.getByRole('button', { name: '历史', exact: true }).click()
    await page.getByText('已停止', { exact: true }).waitFor()
    await page.goto(origin + '/tasks?task=' + task + '&workspace=' + id)
    await page.getByRole('button', { name: '编辑标题', exact: true }).click()
    const titleSheet = page.getByRole('group', { name: '编辑标题', exact: true })
    const titleField = titleSheet.getByLabel('标题', { exact: true })
    assert.equal(await titleField.evaluate((el) => el === document.activeElement), false)
    await titleField.fill('Workspace fixture task revised')
    await page.evaluate(async (id) => {
      const headers = { 'X-Workpane-UI': 'tasks', 'Content-Type': 'application/json' }
      const details = await fetch('/api/browser/tasks?selected=' + id, { headers }).then((r) =>
        r.json(),
      )
      const write = await fetch('/api/browser/tasks/update', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id,
          requestId: crypto.randomUUID(),
          expectedVersion: details.selected.task.version,
          description: 'Concurrent description',
        }),
      })
      if (!write.ok) {
        throw Error(await write.text())
      }
    }, task)
    await titleSheet.getByRole('button', { name: '保存标题' }).click()
    await titleSheet.getByRole('alert').waitFor()
    assert.equal(await titleField.inputValue(), 'Workspace fixture task revised')
    await titleSheet.getByRole('button', { name: '重新载入' }).click()
    await titleSheet.getByRole('alert').waitFor({ state: 'hidden' })
    await titleSheet.getByRole('button', { name: '保存标题' }).click()
    await page.getByText('Concurrent description', { exact: true }).waitFor()
    const taskDetail = page.getByRole('dialog', { name: '任务详情' })
    const assignment = taskDetail.getByRole('combobox', { name: '归属' })
    await assignment.selectOption('')
    await page.getByText('任务已更新。', { exact: true }).waitFor()
    const movedBack = page.waitForResponse(async (response) => {
      const url = new URL(response.url())
      if (
        url.pathname !== '/api/browser/tasks' ||
        url.searchParams.get('selected') !== task ||
        !response.ok()
      ) {
        return false
      }
      return (await response.json()).selected?.task.workspaceId === id
    })
    await assignment.selectOption(id)
    await movedBack
    await assignment
      .locator('option:checked')
      .filter({ hasText: 'Stage One Fixture' })
      .waitFor({ state: 'attached' })
    await taskDetail.getByRole('button', { name: /^优先级/ }).click()
    await taskDetail
      .getByRole('group', { name: '编辑优先级' })
      .getByRole('button', { name: '高', exact: true })
      .click()
    await taskDetail.getByRole('button', { name: /^优先级.*高/ }).waitFor()
    await taskDetail.getByRole('button', { name: '编辑描述', exact: true }).click()
    await taskDetail
      .getByRole('group', { name: '编辑描述' })
      .getByLabel('描述', { exact: true })
      .focus()
    await page.keyboard.press('Escape')
    assert.equal(await taskDetail.getByRole('group', { name: '编辑描述' }).count(), 0)
    await taskDetail.waitFor()
    assert.equal(await page.getByText('活动记录', { exact: true }).count(), 0)
    await page.getByRole('button', { name: '重新打开' }).click()
    await taskDetail.locator('.ux-complete[aria-label="完成任务"]').waitFor()
    await page.getByRole('button', { name: /^截止/ }).click()
    await page.getByRole('button', { name: '其他日期', exact: true }).click()
    await page.getByLabel('截止日期', { exact: true }).fill('2030-01-10')
    await page.getByRole('button', { name: '保存截止', exact: true }).click()
    await taskDetail.getByRole('group', { name: '编辑截止' }).waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: '延期', exact: true }).click()
    await page.getByRole('button', { name: '明早', exact: true }).click()
    await page.getByRole('button', { name: '保存延期', exact: true }).click()
    await page.getByText('延期至', { exact: true }).waitFor()
    await stop()
    await start()
    await page.goto(origin + '/tasks?task=' + task)
    await page
      .locator('.ux-property')
      .filter({ hasText: '截止' })
      .getByText('2030年1月10日', { exact: true })
      .waitFor()
    await page.getByText('合成备注，保留原始证据', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 393)
    await page.goto(origin + '/notifications')
    await page.getByRole('button', { name: '新建独立提醒' }).click()
    await page.getByLabel('提醒内容').fill('Standalone fixture alert')
    await page.getByRole('radio', { name: '信息', exact: true }).press('Space')
    const when = new Date(Date.now() + 3500).toISOString().slice(0, 19)
    await page.locator('.ux-time-choice').click()
    await page.getByLabel('当地日期时间').fill(when)
    await page.getByRole('button', { name: '保存提醒' }).click()
    await page.getByRole('button', { name: /^收件箱/ }).click()
    const row = page
      .getByRole('region', { name: '通知收件箱' })
      .getByRole('listitem')
      .filter({ hasText: 'Standalone fixture alert' })
    await row.waitFor()
    await openDelayedDetail(
      page,
      row.getByRole('button', { name: '查看通知 Standalone fixture alert' }),
      '通知详情',
      (dialog) => dialog.getByRole('heading', { name: 'Standalone fixture alert' }),
    )
    await page.getByRole('button', { name: '标记已读', exact: true }).click()
    await row.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: '历史', exact: true }).click()
    await page.getByRole('img', { name: '已读', exact: true }).waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 393)
    // Stage 1.6: mobile creation, DST validation, failure recovery, navigation and settings.
    await page.getByRole('button', { name: '新建独立提醒', exact: true }).click()
    const composer = page.getByRole('dialog', { name: '新建提醒' })
    assert.equal(
      await composer
        .getByLabel('提醒内容', { exact: true })
        .evaluate((el) => el === document.activeElement),
      false,
    )
    await composer.getByLabel('提醒内容', { exact: true }).fill('Retained local draft')
    await page.evaluate(() => {
      const viewport = new EventTarget()
      Object.assign(viewport, { height: 260, offsetTop: 44, scale: 1 })
      Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
      window.dispatchEvent(new Event('resize'))
    })
    const composerRect = await composer.boundingBox()
    const footerRect = await composer.getByRole('button', { name: '保存提醒' }).boundingBox()
    assert.ok(composerRect.y >= 43 && composerRect.y + composerRect.height <= 305)
    assert.ok(footerRect.y + footerRect.height <= 305)
    assert.equal(await page.locator('#root').evaluate((node) => node.inert), true)
    await page.evaluate(() => {
      delete window.visualViewport
      window.dispatchEvent(new Event('resize'))
    })
    await composer.getByRole('button', { name: '明早 09:00', exact: true }).click()
    assert.equal(
      await composer
        .getByRole('button', { name: '明早 09:00', exact: true })
        .getAttribute('aria-pressed'),
      'true',
    )
    await composer.locator('.ux-time-choice').click()
    assert.equal(await composer.locator('.ux-time-choice').count(), 0)
    assert.ok((await composer.getByLabel('当地日期时间').inputValue()).endsWith('T09:00'))
    await composer.getByText('更多选项', { exact: true }).click()
    await composer
      .getByLabel('通知正文（可选）', { exact: true })
      .fill('Preview body retained after retry')
    await composer.getByLabel('时区（可搜索）').fill('America/New_York')
    await composer.getByLabel('当地日期时间').fill('2027-03-14T02:30')
    await composer.getByText(/这个时间因夏令时跳时/).waitFor()
    assert.equal(
      await composer
        .getByRole('button', { name: '明早 09:00', exact: true })
        .getAttribute('aria-pressed'),
      'false',
    )
    assert.equal(await composer.getByRole('button', { name: '保存提醒' }).isDisabled(), true)
    await composer.getByLabel('当地日期时间').fill('2027-11-07T01:30')
    await composer.getByRole('radio', { name: '第二次（切换后）', exact: true }).check()
    await composer.getByRole('button', { name: '1 小时后', exact: true }).click()
    assert.deepEqual(
      await composer
        .locator('form')
        .evaluate((form) =>
          [...form.elements]
            .filter((el) => el.willValidate && !el.validity.valid)
            .map((el) => ({ name: el.outerHTML, message: el.validationMessage })),
        ),
      [],
    )
    await page.evaluate(() => {
      const real = window.fetch.bind(window)
      let fail = true
      window.fetch = (input, ...args) => {
        if (fail && String(input).endsWith('/api/browser/reminders/save')) {
          fail = false
          return Promise.resolve(
            new Response(JSON.stringify({ error: 'Synthetic save unavailable' }), {
              status: 503,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        return real(input, ...args)
      }
    })
    await composer.getByRole('button', { name: '保存提醒' }).click()
    await composer.getByRole('alert').waitFor()
    assert.equal(
      await composer.getByLabel('提醒内容', { exact: true }).inputValue(),
      'Retained local draft',
    )
    await composer.getByRole('button', { name: '保存提醒' }).click()
    await composer.waitFor({ state: 'hidden' })
    assert.equal(new URL(page.url()).searchParams.get('view'), 'history')
    await page.getByRole('button', { name: '查看个人提醒', exact: true }).click()
    await page.getByRole('dialog', { name: '提醒详情' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('workspace'), 'personal')
    assert.ok(new URL(page.url()).searchParams.get('plan'))
    await page
      .getByRole('dialog', { name: '提醒详情' })
      .getByRole('button', { name: '关闭', exact: true })
      .click()
    await page.getByRole('button', { name: '即将提醒', exact: true }).click()
    await page.reload()
    await page.getByText('Retained local draft', { exact: true }).waitFor()
    await page.getByRole('button', { name: '查看提醒 Retained local draft', exact: true }).click()
    const reminderDetail = page.getByRole('dialog', { name: '提醒详情' })
    assert.equal(await reminderDetail.getByText('原定时间与时区', { exact: true }).count(), 0)
    await reminderDetail.getByRole('button', { name: /提醒时间.*UTC/ }).waitFor()
    await reminderDetail.getByRole('button', { name: 'Retained local draft', exact: true }).click()
    const titleOnly = page.getByRole('group', { name: '编辑提醒内容' })
    assert.equal(await titleOnly.getByRole('radio').count(), 0)
    assert.equal(
      await titleOnly.getByLabel('通知正文（可选）', { exact: true }).inputValue(),
      'Preview body retained after retry',
    )
    await titleOnly
      .getByLabel('通知正文（可选）', { exact: true })
      .fill('Updated notification preview')
    await titleOnly.getByLabel('提醒内容', { exact: true }).fill('Retained local draft edited')
    await titleOnly.getByRole('button', { name: '保存提醒' }).click()
    await reminderDetail
      .getByRole('button', { name: 'Retained local draft edited', exact: true })
      .waitFor()
    await reminderDetail.getByText('Updated notification preview', { exact: true }).waitFor()
    await reminderDetail.getByRole('button', { name: '关闭', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: '通知设置', exact: true }).count(), 0)
    const panel = await openSlowNotificationSettings(page)
    await panel.getByText('免打扰', { exact: true }).click()
    for (const [width, height] of [
      [360, 420],
      [480, 550],
      [680, 440],
      [1024, 780],
    ]) {
      await page.setViewportSize({ width, height })
      await panel.getByLabel('开始', { exact: true }).fill('22:00')
      await panel.getByLabel('结束', { exact: true }).fill('07:00')
      assert.equal(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    }
    await page.goBack()
    await page.getByRole('heading', { name: '通知', exact: true }).waitFor()
    assert.equal(
      await page
        .getByRole('link', { name: '设置', exact: true })
        .evaluate((el) => el === document.activeElement),
      true,
    )
    await page.context().setOffline(true)
    await page.getByRole('button', { name: '历史', exact: true }).click()
    await page.getByText(/当前离线/).waitFor()
    await page.context().setOffline(false)
    await page.getByText('Standalone fixture alert', { exact: true }).waitFor()

    // Redesigned workflows: direct receipt, capture tools and postponement are real persisted actions.
    await page.goto(origin + '/tasks?workspace=' + id)
    await page.getByRole('button', { name: '快速添加任务' }).click()
    const quick = page.getByRole('dialog', { name: '快速添加' })
    await quick.getByLabel('任务标题').fill('Visual workflow fixture')
    await quick.getByRole('button', { name: '设置截止日期' }).click()
    await quick.getByRole('button', { name: '明天', exact: true }).click()
    await quick.getByRole('button', { name: '设为高优先级' }).click()
    await quick.getByRole('button', { name: '添加任务', exact: true }).click()
    assert.equal(
      await page.getByRole('button', { name: '专注', exact: true }).getAttribute('aria-pressed'),
      'true',
    )
    await page.getByRole('button', { name: '查看任务', exact: true }).click()
    const readSelected = () =>
      page.evaluate(async () => {
        const id = new URL(location.href).searchParams.get('task')
        return (
          await fetch('/api/browser/tasks?selected=' + id, {
            headers: { 'X-Workpane-UI': 'tasks' },
          }).then((r) => r.json())
        ).selected.task
      })
    const beforeDefer = await readSelected()
    assert.equal(beforeDefer.priority, 'high')
    assert.equal(beforeDefer.due.type, 'date')
    await page.getByRole('button', { name: '延期', exact: true }).click()
    await page.getByRole('button', { name: '明早', exact: true }).click()
    await page.getByRole('button', { name: '保存延期', exact: true }).click()
    await page.getByText('延期至', { exact: true }).waitFor()
    const deferred = await readSelected()
    assert.equal(deferred.state, 'deferred')
    assert.deepEqual(deferred.due, beforeDefer.due)
    await page.getByRole('button', { name: '关闭', exact: true }).click()
    await page.getByRole('button', { name: '全部任务', exact: true }).click()
    await page.reload()
    assert.equal(
      await page
        .getByRole('button', { name: '全部任务', exact: true })
        .getAttribute('aria-pressed'),
      'true',
    )
    await page.setViewportSize({ width: 360, height: 740 })
    await page.getByRole('button', { name: 'Visual workflow fixture', exact: true }).waitFor()
    const titleY = (await page.getByRole('heading', { name: '任务', exact: true }).boundingBox()).y
    await page.evaluate(() => {
      const original = window.fetch
      window.restoreViewFetch = () => {
        window.fetch = original
      }
      const gate = new Promise((resolve) => {
        window.releaseView = resolve
      })
      window.fetch = async (input, options) => {
        const url = new URL(String(input), location.href)
        if (
          url.pathname === '/api/browser/tasks' &&
          url.searchParams.get('state') === 'completed'
        ) {
          await gate
        }
        return original(input, options)
      }
    })
    await page.getByRole('button', { name: '已完成', exact: true }).click()
    await page.locator('.task-results[aria-busy=true]').waitFor()
    assert.ok((await page.locator('.unified-task-row').count()) > 0)
    assert.equal(
      (await page.getByRole('heading', { name: '任务', exact: true }).boundingBox()).y,
      titleY,
    )
    await page.evaluate(() => window.releaseView())
    await page.locator('.task-results[aria-busy=false]').waitFor({ state: 'attached' })
    assert.equal(
      (await page.getByRole('heading', { name: '任务', exact: true }).boundingBox()).y,
      titleY,
    )
    await page.evaluate(() => window.restoreViewFetch())
    await page.getByRole('button', { name: '全部任务', exact: true }).click()
    await page.locator('.task-results[aria-busy=false]').waitFor({ state: 'attached' })
    if (engine === chromium) {
      const touch = await page.context().newCDPSession(page)
      const row = page
        .locator('.unified-task-row')
        .filter({ has: page.getByRole('button', { name: 'Visual workflow fixture', exact: true }) })
      await row.scrollIntoViewIfNeeded()
      const box = await row.boundingBox()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let i = 1; i <= 6; i++) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + 15 * i, y }],
        })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await row.getByRole('button', { name: '延期', exact: true }).click()
      const swipeDetail = page.getByRole('dialog', { name: '任务详情' })
      await swipeDetail.getByRole('button', { name: '关闭延期选项' }).click()
      await swipeDetail.waitFor()
      await swipeDetail.getByRole('button', { name: '关闭', exact: true }).click()
      await row.scrollIntoViewIfNeeded()
      const again = await row.boundingBox()
      const sx = again.x + again.width / 2
      const sy = again.y + again.height / 2
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: sx, y: sy }],
      })
      for (let i = 1; i <= 6; i++) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: sx - 15 * i, y: sy }],
        })
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await row.getByRole('button', { name: '完成', exact: true }).waitFor()
      await row.getByRole('button', { name: 'Visual workflow fixture', exact: true }).click()
      await touch.detach()
    }
    await page.evaluate(() => scrollTo(0, 0))
    const nav = await page.locator('.task-portal>.core-navbar').boundingBox()
    assert.ok(nav.y === 0 && nav.height >= 44 && nav.height <= 70)
    const addBox = await page.getByRole('button', { name: '快速添加任务' }).boundingBox()
    assert.ok(addBox.width >= 44 && addBox.height >= 44)
    await page.evaluate(() => {
      window.coreNavigationProbe = 'retained'
    })
    const coreNav = page.getByRole('navigation', { name: '工作台导航' })
    await coreNav.getByRole('link', { name: '通知', exact: true }).click()
    await page.getByRole('button', { name: '新建独立提醒' }).waitFor()
    assert.equal(await page.evaluate(() => window.coreNavigationProbe), 'retained')
    await page.goBack()
    await page.getByRole('button', { name: '快速添加任务' }).waitFor()
    await coreNav.getByRole('link', { name: '工作空间', exact: true }).click()
    await page.getByRole('link', { name: '任务', exact: true }).click()
    await page.getByRole('button', { name: '快速添加任务' }).waitFor()
    assert.equal(await page.evaluate(() => window.coreNavigationProbe), 'retained')
    await page.goto(origin + '/notifications?view=upcoming')
    await page.evaluate(async () => {
      const requestId = crypto.randomUUID()
      const schedule = {
        title: 'Direct read fixture',
        when: { local: new Date(Date.now() + 1500).toISOString().slice(0, 19), zone: 'UTC' },
        level: 'information',
      }
      const r = await fetch('/api/browser/reminders/save', {
        method: 'POST',
        headers: { 'X-Workpane-UI': 'tasks', 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, taskId: null, schedule }),
      })
      if (!r.ok) {
        throw Error(await r.text())
      }
      return (await r.json()).id
    })
    await page.getByRole('button', { name: /^收件箱/ }).click()
    const beforeReceiptY = (await page.getByRole('navigation', { name: '通知视图' }).boundingBox())
      .y
    await page.getByRole('button', { name: '标记已读 Direct read fixture', exact: true }).click()
    await page
      .getByRole('button', { name: '查看通知 Direct read fixture', exact: true })
      .waitFor({ state: 'hidden' })
    assert.equal(await page.getByRole('dialog').count(), 0)
    const toast = page.locator('.core-toast')
    await toast.waitFor()
    assert.equal(await toast.evaluate((e) => getComputedStyle(e).position), 'fixed')
    assert.equal(
      (await page.getByRole('navigation', { name: '通知视图' }).boundingBox()).y,
      beforeReceiptY,
    )
    await toast.getByRole('button', { name: '关闭提示' }).focus()
    const progress = await toast
      .locator('.toast-track>div')
      .evaluate((e) => getComputedStyle(e).transform)
    await page.waitForTimeout(3200)
    assert.equal(
      await toast.locator('.toast-track>div').evaluate((e) => getComputedStyle(e).transform),
      progress,
    )
    await page.getByRole('button', { name: '历史', exact: true }).focus()
    await toast.waitFor({ state: 'hidden', timeout: 4000 })

    await page.getByRole('button', { name: '历史', exact: true }).click()
    await page.getByRole('button', { name: '查看通知 Direct read fixture', exact: true }).waitFor()

    if (engine === chromium) {
      const touch = await page.context().newCDPSession(page)
      async function swipe(row, dx) {
        await row.scrollIntoViewIfNeeded()
        const box = await row.boundingBox()
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x, y }],
        })
        for (let i = 1; i <= 6; i++) {
          await touch.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: x + (dx * i) / 6, y }],
          })
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      const historyRow = page
        .locator('.notice-list .swipe-row')
        .filter({ hasText: 'Direct read fixture' })
      await swipe(historyRow, 90)
      await swipe(historyRow, -90)
      assert.equal(await historyRow.locator('.swipe-action').count(), 0)
      assert.equal(
        await historyRow.locator('.swipe-surface').evaluate((e) => e.style.transform),
        'translateX(0px)',
      )
      await page.evaluate(async () => {
        const r = await fetch('/api/browser/reminders/save', {
          method: 'POST',
          headers: { 'X-Workpane-UI': 'tasks', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId: crypto.randomUUID(),
            taskId: null,
            schedule: {
              title: 'Delete swipe fixture',
              when: {
                local: new Date(Date.now() + 3600000).toISOString().slice(0, 19),
                zone: 'UTC',
              },
              level: 'information',
            },
          }),
        })
        return (await r.json()).id
      })
      await page.getByRole('button', { name: '即将提醒', exact: true }).click()
      const planRow = page
        .locator('.notice-list .swipe-row')
        .filter({ hasText: 'Delete swipe fixture' })
      await planRow.waitFor()
      await swipe(planRow, -90)
      await planRow.getByRole('button', { name: '删除', exact: true }).click()
      await planRow.waitFor({ state: 'hidden' })
      await page.getByRole('status').filter({ hasText: '提醒已删除' }).waitFor()
      await page.getByRole('button', { name: '历史', exact: true }).click()
      await page.getByRole('button', { name: '查看提醒 Delete swipe fixture' }).waitFor()
      await touch.detach()
    }

    await page.goto(origin + '/tasks?workspace=' + id + '&view=all')
    await page.getByRole('button', { name: '筛选任务' }).click()
    const filters = page.getByRole('dialog', { name: '筛选任务' })
    assert.equal(await filters.getByRole('combobox').count(), 0)
    await filters
      .getByRole('group', { name: '优先级选项', exact: true })
      .getByRole('button', { name: '高', exact: true })
      .click()
    await filters
      .getByRole('group', { name: '截止选项', exact: true })
      .getByRole('button', { name: '未来七天', exact: true })
      .click()
    await filters.getByRole('button', { name: '应用筛选' }).click()
    await page.getByRole('button', { name: '清除优先级筛选' }).waitFor()
    await page.getByRole('button', { name: '清除截止筛选' }).waitFor()

    // UX review: use the active filter and open a task assigned elsewhere via its receipt.
    await page.getByRole('button', { name: '快速添加任务' }).click()
    await page.getByLabel('任务标题').fill('Cross-scope capture fixture')
    await page.getByLabel('归属', { exact: true }).selectOption('')
    await page.getByRole('button', { name: '添加任务', exact: true }).click()
    await page.getByRole('button', { name: '快速添加任务' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('workspace'), id)
    await page.getByRole('button', { name: '清除截止筛选' }).waitFor()
    assert.equal(
      await page.getByRole('button', { name: 'Cross-scope capture fixture', exact: true }).count(),
      0,
    )
    await page.getByRole('button', { name: '查看任务', exact: true }).click()
    await page
      .getByRole('dialog', { name: '任务详情' })
      .getByText('Cross-scope capture fixture', { exact: true })
      .waitFor()
    await page
      .getByRole('dialog', { name: '任务详情' })
      .getByRole('button', { name: '关闭', exact: true })
      .click()

    async function uiWrite(target, path, payload) {
      return target.evaluate(
        async ({ path, payload }) => {
          const response = await fetch('/api/browser/' + path, {
            method: 'POST',
            headers: { 'X-Workpane-UI': 'tasks', 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...payload, requestId: crypto.randomUUID() }),
          })
          if (!response.ok) {
            throw Error(await response.text())
          }
          return response.json()
        },
        { path, payload },
      )
    }
    for (const suffix of ['3', '2', '1']) {
      await uiWrite(page, 'tasks/create', {
        title: 'Completion position ' + suffix,
        workspaceId: id,
      })
    }
    await page.goto(origin + '/tasks?workspace=' + id + '&view=focus')
    const third = page.getByRole('button', { name: 'Completion position 3', exact: true })
    const beforeY = (await third.boundingBox()).y
    for (const suffix of ['1', '2', '3']) {
      const button = page.getByRole('button', {
        name: '完成 Completion position ' + suffix,
        exact: true,
      })
      await button.focus()
      await page.keyboard.press('Enter')
      const completed = page.getByRole('button', {
        name: '已完成 Completion position ' + suffix,
        exact: true,
      })
      await completed.waitFor()
      assert.equal(await completed.evaluate((el) => el === document.activeElement), true)
      await page
        .getByRole('status')
        .filter({ hasText: '已完成 · Completion position ' + suffix })
        .waitFor()
      assert.equal((await third.boundingBox()).y, beforeY)
    }
    await capture(page, 'retained-completions')
    await page.getByRole('button', { name: '撤销完成', exact: true }).click()
    await page.getByRole('button', { name: '完成 Completion position 3', exact: true }).waitFor()
    await page.getByRole('button', { name: '已完成 Completion position 1', exact: true }).waitFor()
    await page.getByRole('button', { name: '已完成 Completion position 2', exact: true }).waitFor()
    await page.getByRole('button', { name: '全部任务', exact: true }).click()
    await page.locator('.task-results[aria-busy=false]').waitFor({ state: 'attached' })
    assert.equal(
      await page.getByRole('button', { name: '已完成 Completion position 1', exact: true }).count(),
      0,
    )

    const west = await browser.newPage({
      viewport: { width: 393, height: 600 },
      hasTouch: true,
      timezoneId: 'America/Los_Angeles',
    })
    await west.goto(origin + '/notifications?workspace=' + id + '&view=history')
    await west.getByRole('button', { name: '新建独立提醒' }).click()
    await west.getByLabel('提醒内容').fill('Personal receipt fixture')
    await west.getByRole('button', { name: '保存提醒' }).click()
    await west.getByText('提醒已保存。', { exact: true }).waitFor()
    assert.equal(new URL(west.url()).searchParams.get('workspace'), id)
    assert.equal(new URL(west.url()).searchParams.get('view'), 'history')
    await west.getByRole('button', { name: '查看个人提醒' }).click()
    await west
      .getByRole('dialog', { name: '提醒详情' })
      .getByRole('button', { name: 'Personal receipt fixture', exact: true })
      .waitFor()

    await west
      .getByRole('dialog', { name: '提醒详情' })
      .getByRole('button', { name: '关闭', exact: true })
      .click()
    await west.goto(origin + '/notifications?workspace=' + id + '&view=upcoming')
    await west.getByRole('button', { name: '新建独立提醒' }).click()
    const repeatForm = west.getByRole('dialog', { name: '新建提醒' })
    await repeatForm.getByLabel('提醒内容').fill('Workspace recurring fixture')
    await repeatForm.getByRole('button', { name: '重复 · 一次' }).click()
    await repeatForm.getByRole('button', { name: '每天', exact: true }).click()
    await repeatForm.getByText('更多选项', { exact: true }).click()
    await repeatForm.getByLabel('提醒归属').selectOption(id)
    await repeatForm.getByRole('radio', { name: '闹钟级', exact: true }).press('Space')
    await repeatForm.getByText(/最多保留 5 分钟.*遵循系统专注和静音设置/).waitFor()
    await repeatForm.getByRole('button', { name: '保存提醒' }).click()
    await west
      .getByRole('button', { name: '查看提醒 Workspace recurring fixture', exact: true })
      .click()
    const repeating = west.getByRole('dialog', { name: '提醒详情' })
    const nextTime = repeating.locator('time').first()
    const firstTime = await nextTime.getAttribute('datetime')
    await repeating.getByRole('button', { name: '跳过下一次', exact: true }).click()
    await west.getByText('已跳过下一次', { exact: true }).waitFor()
    assert.ok(Date.parse(await nextTime.getAttribute('datetime')) > Date.parse(firstTime))
    await repeating.getByRole('button', { name: '暂停', exact: true }).click()
    await repeating.getByRole('button', { name: '恢复计划', exact: true }).click()
    await repeating.getByRole('button', { name: '暂停', exact: true }).waitFor()
    await repeating.getByRole('button', { name: '关闭', exact: true }).click()

    const year = new Date().getUTCFullYear() + 1
    const timezoneCases = [
      ['Winter 09', year + '-12-10T17:00', '09:00', 'PST'],
      ['Summer 09', year + '-07-10T16:00', '09:00', 'PDT'],
      ['Prior local day', year + '-12-11T01:00', '17:00', 'PST'],
    ]
    for (const [title, local] of timezoneCases) {
      await uiWrite(west, 'reminders/save', {
        taskId: null,
        schedule: { title, level: 'information', when: { local, zone: 'UTC' } },
      })
    }
    await west.goto(origin + '/notifications?workspace=personal&view=upcoming')
    await west.locator('.ux-upcoming-timeline').first().waitFor()
    for (const [title, local, clock, code] of timezoneCases) {
      const row = west.getByRole('button', { name: '查看提醒 ' + title, exact: true })
      const stamp = row.locator('time')
      await stamp.getByText(code, { exact: true }).waitFor()
      assert.ok((await stamp.textContent()).startsWith(clock))
      assert.equal(await stamp.getAttribute('datetime'), local + ':00.000Z')
      if (title === 'Prior local day') {
        const grouping = await row.evaluate(
          (el) => el.closest('.ux-feed-group').querySelector('h2').textContent,
        )
        assert.match(grouping, /12月10日/)
      }
      await row.click()
      const details = west.getByRole('dialog', { name: '提醒详情' })
      await details
        .getByRole('button', { name: new RegExp('提醒时间.*' + clock + ' ' + code) })
        .waitFor()
      if (title === 'Prior local day') {
        await capture(west, 'device-zone-detail')
      }
      if (title === 'Winter 09') {
        await details.getByRole('button', { name: /提醒时间/ }).click()
        await west.getByLabel('当地日期时间').waitFor()
        assert.ok(
          (await west.getByLabel('当地日期时间').inputValue()).startsWith(year + '-12-10T09:00'),
        )
        await west.getByRole('button', { name: '关闭提醒属性编辑' }).click()
      }
      await details.getByRole('button', { name: '关闭', exact: true }).click()
    }
    await west.close()

    async function publish(title, text, reference) {
      const response = await fetch(origin + '/api/content', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          workspaceId: id,
          title,
          kind: 'markdown',
          entry: 'doc.md',
          files: [{ path: 'doc.md', data: text }],
          ...reference,
        }),
      })
      assert.equal(response.status, 201)
      return response.json()
    }
    const fixed = await publish('Pinned UX destination', '# Pinned destination')
    await publish('Pinned UX destination', '# New destination', {
      contentId: fixed.id,
      expectedRevision: fixed.revisionId,
    })
    const source = await publish(
      'UX link source',
      '[Pinned link](' + fixed.link + ')\n\n[External link](https://example.org/)',
    )
    await page.goto(origin + source.link)
    const link = page.getByRole('link', { name: 'Pinned link', exact: true })
    assert.equal(await link.getAttribute('target'), null)
    assert.equal(
      await page.getByRole('link', { name: 'External link', exact: true }).getAttribute('target'),
      '_blank',
    )
    await link.click()
    await page.getByRole('heading', { name: 'Pinned destination', exact: true }).waitFor()
    assert.equal(page.context().pages().length, 1)
    await page.getByRole('button', { name: '窗格 1 返回', exact: true }).click()
    await page.getByRole('link', { name: 'Pinned link', exact: true }).waitFor()
  },
)
