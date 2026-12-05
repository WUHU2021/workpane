import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const base =
  process.env.EXPERIENCE_TASK_REF_URL || 'http://127.0.0.1:38971/test/e2e/experience-task-ref.html'
const out = process.env.EXPERIENCE_TASK_REF_ARTIFACTS || '/tmp/workpane-taskref-r7'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const report = []
const wait = (page) => page.locator('.experience-task-ref').waitFor()
const refresh = (page) => page.getByRole('button', { name: '刷新任务状态' }).click()
try {
  for (const width of [320, 390, 1280]) {
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => {
        globalThis[Symbol.for('openui.devtools.autoMount')] = true
      })
      await page.goto(base)
      await wait(page)
      await page.getByText('待处理', { exact: true }).waitFor()
      assert.equal(
        await page.locator('[data-experience-id="note"] input').inputValue(),
        '已保存记录',
      )
      assert.equal(await page.locator('[data-experience-id="amount"] input').inputValue(), '')
      await page.locator('[data-experience-id="note"] input').fill('未保存的家人记录')
      await page.locator('[data-experience-id="amount"] input').fill('0')
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-open.png`, fullPage: true })
      await page.getByRole('button', { name: '标记完成', exact: true }).click()
      await page.getByText('已完成', { exact: true }).waitFor()
      assert(await page.getByRole('button', { name: '任务已完成', exact: true }).isDisabled())
      assert.equal(
        await page.locator('[data-experience-id="note"] input').inputValue(),
        '未保存的家人记录',
      )
      assert.equal(await page.locator('[data-experience-id="amount"] input').inputValue(), '0')
      assert.equal(
        await page.evaluate(
          () => window.control.requests.filter((r) => r.path.endsWith('/action')).length,
        ),
        1,
      )
      assert.equal(
        await page.evaluate(
          () =>
            window.control.requests.find((r) => r.path.endsWith('/action')).input.expectedVersion,
        ),
        1,
      )
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      )
      await page.screenshot({
        path: `${out}/${width}-${colorScheme}-completed.png`,
        fullPage: true,
      })
      assert.deepEqual(errors, [])
      report.push({ width, colorScheme, completion: true, statePreserved: true })
      await page.close()
    }
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.addInitScript(() => {
    globalThis[Symbol.for('openui.devtools.autoMount')] = true
  })
  await page.goto(base)
  await wait(page)
  await page.getByText('待处理', { exact: true }).waitFor()
  await page.locator('[data-experience-id="note"] input').fill('刷新不可丢失')
  await page.evaluate(() => {
    window.control.task = {
      ...window.control.task,
      title: '物业已回复，等待家人确认',
      state: 'waiting_user',
      version: 2,
    }
  })
  await page.waitForTimeout(3100)
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
  })
  await page.getByText('等我决定', { exact: true }).waitFor()
  assert.equal(
    await page.evaluate(
      () => window.control.requests.filter((r) => r.path.endsWith('/context')).length,
    ),
    2,
  )
  assert.equal(await page.locator('[data-experience-id="note"] input').inputValue(), '刷新不可丢失')
  await page.evaluate(() => {
    window.control.conflict = true
  })
  await page.getByRole('button', { name: '标记完成', exact: true }).click()
  await page.getByText('已完成', { exact: true }).waitFor()
  await page.getByRole('alert').filter({ hasText: '任务版本冲突' }).waitFor()
  assert.equal(
    await page.evaluate(
      () => window.control.requests.filter((r) => r.path.endsWith('/action')).length,
    ),
    1,
  )
  assert.equal(await page.locator('[data-experience-id="note"] input').inputValue(), '刷新不可丢失')
  await page.screenshot({ path: `${out}/conflict.png`, fullPage: true })
  await page.evaluate(() => {
    window.control.task = null
  })
  await refresh(page)
  await page.getByText('任务不可用', { exact: true }).waitFor()
  assert(await page.getByRole('button', { name: '标记完成', exact: true }).isDisabled())
  await page.evaluate(() => {
    window.control.error = true
  })
  await refresh(page)
  await page.getByRole('alert').filter({ hasText: '任务读取失败' }).waitFor()
  await page.screenshot({ path: `${out}/unavailable.png`, fullPage: true })
  await page.evaluate(() => {
    window.control.error = false
    window.control.task = { id: 'task-a', title: '已取消核实', state: 'cancelled', version: 9 }
  })
  await refresh(page)
  await page.getByText('已取消', { exact: true }).waitFor()
  assert(await page.getByRole('button', { name: '任务已取消', exact: true }).isDisabled())
  assert.equal(
    await page.evaluate(
      () => window.control.requests.filter((r) => r.path.endsWith('/state-read')).length,
    ),
    1,
  )
  await page.evaluate(() => {
    window.control.delay = 1000
  })
  const click = refresh(page)
  await page.getByText('正在读取任务…', { exact: true }).waitFor()
  assert(await page.getByRole('button', { name: '任务已取消', exact: true }).isDisabled())
  await click
  await page.getByText('已取消', { exact: true }).waitFor()
  await page.close()
  for (const suffix of ['?preview', '?preview&root', '?readonly']) {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await p.addInitScript(() => {
      globalThis[Symbol.for('openui.devtools.autoMount')] = true
    })
    await p.goto(base + suffix)
    await wait(p)
    await p.getByText('待处理', { exact: true }).waitFor()
    if (suffix.includes('preview')) {
      await p.getByRole('button', { name: '标记完成', exact: true }).click()
      assert.equal(await p.evaluate(() => window.control.requests.length), 0)
      assert.equal(
        await p.evaluate(() => window.__workpaneExperiencePreview.blockedEffects.length),
        1,
      )
      assert(await p.getByText('待处理', { exact: true }).isVisible())
    } else {
      assert.equal(await p.getByRole('button', { name: '标记完成', exact: true }).count(), 0)
    }
    await p.screenshot({
      path: `${out}/${suffix.includes('root') ? 'root' : suffix.includes('preview') ? 'preview' : 'readonly'}.png`,
      fullPage: true,
    })
    await p.close()
  }
  const editor = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await editor.addInitScript(() => {
    globalThis[Symbol.for('openui.devtools.autoMount')] = true
  })
  await editor.goto(base + '?preview&editor')
  await wait(editor)
  const trigger = editor.locator('[data-experience-id="editor:edit"]')
  const field = editor.locator('[data-experience-id="amount"] input')
  await trigger.click()
  await field.fill('0')
  await field.fill('bad')
  assert.equal(await field.getAttribute('aria-invalid'), 'true')
  assert(await editor.getByRole('button', { name: '标记完成', exact: true }).isDisabled())
  assert(await editor.locator('[data-experience-id="save-state"]').isDisabled())
  // Deliberately saturate the event gate; Escape must remain a local recovery.
  await editor.evaluate(() => {
    const el = document.querySelector('[data-experience-id="amount"] input')
    for (let i = 0; i < 40; i++) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    }
  })
  await field.press('Escape')
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
  assert(await trigger.evaluate((e) => e === document.activeElement))
  await editor.waitForTimeout(1100)
  await trigger.click()
  assert.equal(await field.inputValue(), 'bad')
  assert(await editor.getByRole('button', { name: '标记完成', exact: true }).isDisabled())
  await field.press('Escape')
  assert.equal(await editor.evaluate(() => window.control.requests.length), 0)
  assert.equal(
    await editor.evaluate(() => window.__workpaneExperiencePreview.blockedEffects.length),
    0,
  )
  await editor.screenshot({ path: `${out}/invalid-escape.png`, fullPage: true })
  await editor.close()
  report.push({
    focusThrottled: true,
    conflictReadback: true,
    noWriteRetry: true,
    missingErrorCancelled: true,
    readOnly: true,
    root: true,
    previewNoSideEffects: true,
    invalidEscapeRetainsDraft: true,
  })
  const savePage = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const saveErrors = []
  savePage.on('pageerror', (error) => saveErrors.push(error.message))
  await savePage.goto(base)
  const amount = savePage.locator('[data-experience-id="amount"] input')
  const save = savePage.locator('[data-experience-id="save-state"]')
  await amount.fill('100')
  await save.click()
  await savePage.waitForFunction(() => Boolean(window.control.releaseSave))
  await amount.fill('120')
  await savePage.evaluate(() => window.control.releaseSave())
  await savePage.waitForFunction(
    () => !document.querySelector('[data-experience-id="save-state"]').disabled,
  )
  assert.equal(await amount.inputValue(), '120')
  assert.equal(await savePage.evaluate(() => window.control.saved.amount), 100)
  await save.click()
  await savePage.waitForFunction(() => Boolean(window.control.releaseSave))
  await savePage.evaluate(() => {
    window.control.saveConflict = true
    window.control.releaseSave()
  })
  await savePage.waitForFunction(
    () => !document.querySelector('[data-experience-id="save-state"]').disabled,
  )
  assert.equal(await amount.inputValue(), '120')
  assert.equal(await savePage.evaluate(() => window.control.saved.amount), 100)
  await save.click()
  await savePage.waitForFunction(() => Boolean(window.control.releaseSave))
  await savePage.evaluate(() => {
    window.control.saveConflict = false
    window.control.unmount()
    window.control.releaseSave()
  })
  await savePage.waitForFunction(() => window.control.saved.amount === 120)
  assert.equal(await save.count(), 0)
  assert.deepEqual(saveErrors, [])
  await savePage.close()
  report.push({ inFlightEditPreserved: true, conflictPreservesDraft: true, safeAfterUnmount: true })
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2))
  console.log('TaskRef browser regression passed')
} finally {
  await browser.close()
}
