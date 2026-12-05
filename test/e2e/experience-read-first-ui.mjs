import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const base =
  process.env.EXPERIENCE_READ_FIRST_URL ||
  'http://127.0.0.1:8785/test/e2e/experience-read-first.html'
const out = process.env.EXPERIENCE_READ_FIRST_ARTIFACTS || '/tmp/workpane-read-first'
const browserName = process.env.EXPERIENCE_BROWSER || 'chromium'
const browserType = { chromium, webkit }[browserName]
if (!browserType) {
  throw Error('EXPERIENCE_BROWSER must be chromium or webkit')
}
mkdirSync(out, { recursive: true })
const browser = await browserType.launch({
  ...(browserName === 'webkit' && process.env.EXPERIENCE_WEBKIT_EXECUTABLE
    ? { executablePath: process.env.EXPERIENCE_WEBKIT_EXECUTABLE }
    : {}),
})
const report = []
try {
  for (const width of [320, 390, 1280]) {
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        colorScheme,
        reducedMotion: 'reduce',
      })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(base)
      const trigger = page.locator('[data-experience-id="panel:edit"]')
      const amount = page.locator('[data-experience-id="amount"] input')
      const nested = page.locator('[data-experience-id="nested:edit"]')
      const nestedInput = page.locator('[data-experience-id="nestedField"] input')
      await trigger.waitFor()
      assert.equal(await page.locator('.experience-diagnostic').count(), 0)
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
      assert.equal(await amount.isVisible(), false)
      assert.equal(await amount.count(), 1)
      assert(await page.getByText('先核对缺失条件，再记录选择。', { exact: true }).isVisible())
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      )
      assert.deepEqual(
        await trigger.evaluate((el) => ({
          width: el.getBoundingClientRect().width,
          height: el.getBoundingClientRect().height,
          text: el.innerText.trim(),
        })),
        { width: 44, height: 44, text: '' },
      )
      assert.equal(
        await trigger.getAttribute('aria-label'),
        '编辑：对象 A · 较长名称仍保留完整身份',
      )
      assert(
        (await page.locator('section[data-experience-id="inline"]').boundingBox()).height < 100,
      )
      await trigger.focus()
      await page.keyboard.press('Tab')
      assert(
        await page
          .locator('[data-experience-id="inline:edit"]')
          .evaluate((el) => el === document.activeElement),
      )
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-read.png`, fullPage: true })
      await trigger.press('Enter')
      assert.equal(
        await trigger.getAttribute('aria-label'),
        '收起编辑：对象 A · 较长名称仍保留完整身份',
      )
      assert(await amount.evaluate((el) => el === document.activeElement))
      const geometry = await page.evaluate(() => {
        const field = document.querySelector('[data-experience-id="amount"]')
        const next = document.querySelector('[data-experience-id="adjacent"]')
        const control = field.querySelector('input')
        const label = field.querySelector('label')
        const summary = document.querySelector(
          '[data-experience-id="longSummary"] .experience-inline-summary',
        )
        const title = summary.querySelector('span')
        const value = summary.querySelector('strong')
        const button = summary.querySelector('button').getBoundingClientRect()
        const summaryNoOverlap = [title, value].every((el) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return [...range.getClientRects()].every(
            (r) => r.bottom <= button.top || r.top >= button.bottom || r.right <= button.left + 1,
          )
        })
        const fact = document.querySelectorAll('.experience-fact-row dl')[1]
        const factLabel = fact.querySelector('dt')
        const factValue = fact.querySelector('dd')
        const header = document.querySelector('.experience-object-heading')
        const identity = header.querySelector('div')
        const status = header.querySelector('.experience-object-status')
        return {
          summaryNoOverlap,
          factBelow:
            factValue.getBoundingClientRect().top >= factLabel.getBoundingClientRect().bottom,
          fieldGap: next.getBoundingClientRect().top - field.getBoundingClientRect().bottom,
          labelGap: control.getBoundingClientRect().top - label.getBoundingClientRect().bottom,
          labelBeside: label.getBoundingClientRect().right <= control.getBoundingClientRect().left,
          statusBelow:
            status.getBoundingClientRect().top >= identity.getBoundingClientRect().bottom,
          summaryBelow: value.getBoundingClientRect().top >= title.getBoundingClientRect().bottom,
          summaryLeft: Math.abs(
            value.getBoundingClientRect().left - title.getBoundingClientRect().left,
          ),
        }
      })
      assert(geometry.summaryNoOverlap)
      assert(geometry.fieldGap >= 15)
      assert(geometry.labelBeside || geometry.labelGap >= 7)
      if (width <= 390) {
        assert(geometry.factBelow)
        assert(geometry.statusBelow)
      }
      await page.screenshot({
        path: `${out}/${width}-${colorScheme}-expanded-spacing.png`,
        fullPage: true,
      })
      await amount.fill('0')
      await page.waitForFunction(() => window.currentState?.amount === 0)
      await page.evaluate(
        () =>
          (window.retainedInput = document.querySelector('[data-experience-id="amount"] input')),
      )
      await amount.fill('bad')
      assert.equal(await amount.getAttribute('aria-invalid'), 'true')
      await amount.press('Escape')
      assert(await trigger.evaluate((el) => el === document.activeElement))
      assert.equal(await amount.isVisible(), false)
      assert(await page.getByText('有无效输入，展开修正', { exact: true }).isVisible())
      assert.equal(await page.locator('[data-experience-id="save-state"]').isDisabled(), true)
      await page.screenshot({
        path: `${out}/${width}-${colorScheme}-hidden-invalid.png`,
        fullPage: true,
      })
      await trigger.click()
      assert.equal(await amount.inputValue(), 'bad')
      assert(await amount.evaluate((el) => el === window.retainedInput))
      assert.equal(await amount.getAttribute('aria-invalid'), 'true')
      await amount.fill('17.')
      await nested.click()
      assert(await nestedInput.evaluate((el) => el === document.activeElement))
      await nestedInput.fill('bad-nested')
      await nestedInput.press('Escape')
      assert(await nested.evaluate((el) => el === document.activeElement))
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
      await page.locator('[data-experience-id="panel:close"]').click()
      await trigger.click()
      assert(await nestedInput.evaluate((el) => el === document.activeElement))
      assert.equal(await nestedInput.inputValue(), 'bad-nested')
      await nestedInput.fill('8.')
      await page.locator('[data-experience-id="panel:close"]').click()
      assert.equal(await page.evaluate(() => window.currentState.amount), 17)
      assert.equal(await page.evaluate(() => window.currentState.nestedValue), 8)
      assert(await trigger.evaluate((el) => el === document.activeElement))
      await trigger.click()
      await amount.fill('')
      assert.equal(await page.evaluate(() => window.currentState.amount), null)
      assert.equal(await page.locator('[data-experience-id="save-state"]').isDisabled(), false)
      await page.locator('[data-experience-id="inline:edit"]').click()
      const inline = page.locator('[data-experience-id="inlineField"] input')
      await inline.fill('9')
      await inline.press('Escape')
      assert.equal(await page.evaluate(() => window.currentState.inlineValue), 9)
      assert(await page.getByText('有未保存的更改', { exact: true }).isVisible())
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      )
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-edited.png`, fullPage: true })
      assert.deepEqual(errors, [])
      report.push({ browser: browserName, width, colorScheme, geometry, passed: true })
      await page.close()
    }
  }
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2))
  console.log(
    'Read-first controls: summaries, keyboard/focus, nested Escape, hidden raw invalid, state/null and explicit-save checks passed',
  )
} finally {
  await browser.close()
}
