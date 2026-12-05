// When serving this harness directly with Vite, first run npm run prepare:openui.
// npm test/build/start already apply the required upstream patches.
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const browserName = process.env.EXPERIENCE_BROWSER || 'chromium'
const out = process.env.EXPERIENCE_GRID_ARTIFACTS || `/tmp/workpane-readable-grid-${browserName}`
const base =
  process.env.EXPERIENCE_GRID_URL || 'http://127.0.0.1:8806/test/e2e/experience-readable-grid.html'
mkdirSync(out, { recursive: true })
const browser = await { chromium, webkit }[browserName].launch(
  browserName === 'webkit' && process.env.EXPERIENCE_WEBKIT_EXECUTABLE
    ? { executablePath: process.env.EXPERIENCE_WEBKIT_EXECUTABLE }
    : {},
)
const report = []
const widths = process.env.EXPERIENCE_GRID_NARROW_ONLY ? [320, 390] : [320, 390, 1280]
const mins = process.env.EXPERIENCE_GRID_NARROW_ONLY ? [175] : [0, 150, 175, 340]
try {
  for (const width of widths) {
    for (const colorScheme of ['light', 'dark']) {
      for (const min of mins) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme })
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message))
        await page.goto(`${base}?min=${min}`)
        const first = page.locator('section[data-experience-id="first"]')
        const trigger = page.locator('[data-experience-id="first:edit"]')
        const amount = page.locator('[data-experience-id="amount"] input')
        await trigger.waitFor()
        assert.equal(await page.locator('.experience-diagnostic').count(), 0)
        const before = await first.boundingBox()
        const grid = page.locator('.experience-grid[data-experience-id="objects"]')
        const gridBox = await grid.boundingBox()
        if (width < 600) {
          assert(Math.abs(before.width - gridBox.width) < 1)
        } else {
          assert(before.width >= 320)
        }
        const compact = await page
          .locator('.experience-grid[data-experience-id="compact"]')
          .evaluate((el) => [...el.children].map((c) => c.getBoundingClientRect().top))
        assert.equal(compact[0], compact[1])
        assert(
          (
            await page
              .locator('section[data-experience-id="inline"] .experience-inline-number')
              .boundingBox()
          ).height < 26,
        )
        const otherWidths = await page
          .locator('.experience-object-panel')
          .evaluateAll((es) => es.map((el) => el.getBoundingClientRect().width))
        assert(otherWidths.every((w) => w >= Math.min(320, width - 82) - 1))
        await page.screenshot({
          path: `${out}/${width}-${colorScheme}-${min}-read.png`,
          fullPage: true,
        })
        await trigger.click()
        assert(await amount.evaluate((el) => el === document.activeElement))
        assert(Math.abs((await first.boundingBox()).width - gridBox.width) < 1)
        await page.evaluate(
          () =>
            (window.retainedAmount = document.querySelector('[data-experience-id="amount"] input')),
        )
        await amount.fill('1379.25')
        await page.waitForFunction(() => window.currentState?.amount === 1379.25)
        const unit = await page
          .locator('[data-experience-id="amount"] .experience-unit')
          .boundingBox()
        assert(unit.height < 25)
        assert((await amount.boundingBox()).width >= 144)
        await page.locator('[data-experience-id="nestedEdit:edit"]').click()
        await page.locator('[data-experience-id="first:close"]').click()
        assert(await trigger.evaluate((el) => el === document.activeElement))
        assert(Math.abs((await first.boundingBox()).width - before.width) < 1)
        await trigger.click()
        assert(await amount.evaluate((el) => el === window.retainedAmount))
        assert.equal(await amount.inputValue(), '1379.25')
        await amount.fill('bad')
        await amount.press('Escape')
        assert(await trigger.evaluate((el) => el === document.activeElement))
        await trigger.click()
        assert.equal(await amount.inputValue(), 'bad')
        await amount.fill('')
        await page.waitForFunction(() => window.currentState?.amount === null)
        await amount.fill('0')
        await page.waitForFunction(() => window.currentState?.amount === 0)
        await amount.fill('1379.25')
        await page.screenshot({
          path: `${out}/${width}-${colorScheme}-${min}-edit.png`,
          fullPage: true,
        })
        await page.locator('[data-experience-id="first:close"]').click()
        await page.locator('[data-experience-id="second:edit"]').click()
        const longUnit = page.locator('[data-experience-id="other"] .experience-unit')
        assert.equal(await longUnit.textContent(), '每分钟到达人数（人/分钟）')
        assert(await longUnit.evaluate((el) => el.scrollWidth <= el.clientWidth))
        if (width === 320) {
          assert((await longUnit.boundingBox()).height > 25)
        }
        await page.screenshot({
          path: `${out}/${width}-${colorScheme}-${min}-long-unit.png`,
          fullPage: true,
        })
        await page.locator('[data-experience-id="second:close"]').click()
        const inline = page.locator('section[data-experience-id="inline"]')
        await page.locator('[data-experience-id="inline:edit"]').click()
        const outer = page.locator('.experience-grid[data-experience-id="inlineGrid"]')
        assert((await inline.boundingBox()).width > (await outer.boundingBox()).width - 70)
        await page.locator('[data-experience-id="inline:close"]').click()
        await page.getByRole('checkbox', { name: '显示复杂对象' }).uncheck()
        assert.equal(
          await page
            .locator('.experience-grid[data-experience-id="conditional"] .experience-object-panel')
            .count(),
          0,
        )
        await page.getByRole('checkbox', { name: '显示复杂对象' }).check()
        assert(
          (
            await page
              .locator(
                '.experience-grid[data-experience-id="conditional"] .experience-object-panel',
              )
              .boundingBox()
          ).width >=
            Math.min(320, width - 32) - 1,
        )
        const measures = page.locator('[data-experience-id="unitFacts"] .experience-fact-measure')
        assert.equal(await measures.count(), 5)
        assert(
          await measures.evaluateAll((es) =>
            es.every((e) => {
              const [value, unit] = e.children
              return (
                Math.abs(value.getBoundingClientRect().top - unit.getBoundingClientRect().top) < 5
              )
            }),
          ),
        )
        assert.equal(
          await page.locator('[data-experience-id="unitFacts"] .experience-fact-detail').count(),
          3,
        )
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        )
        const contextA = page.getByRole('button', {
          name: '编辑：对象甲 · 完整较长身份 · 费用',
          exact: true,
        })
        const contextB = page.getByRole('button', { name: '编辑：对象乙 · 费用', exact: true })
        assert.equal(await contextA.count(), 1)
        assert.equal(await contextB.count(), 1)
        assert.equal(
          await page.getByRole('button', { name: '编辑：继承对象 · 费用', exact: true }).count(),
          1,
        )
        assert.equal(
          await page
            .getByRole('button', { name: '编辑：明确覆盖对象 · 费用', exact: true })
            .count(),
          1,
        )
        const contextSummary = page.locator(
          'section[data-experience-id="contextFirst"] .experience-inline-summary',
        )
        assert(!(await contextSummary.innerText()).includes('对象甲'))
        await contextA.click()
        const contextGroup = page.getByRole('group', {
          name: '编辑：对象甲 · 完整较长身份 · 费用',
          exact: true,
        })
        const contextInput = contextGroup.locator('input')
        assert(await contextGroup.locator('.experience-editor-context').isVisible())
        assert(await contextInput.evaluate((el) => el === document.activeElement))
        const contextGrid = await page
          .locator('.experience-grid[data-experience-id="contextGrid"]')
          .boundingBox()
        const contextBox = await page
          .locator('section[data-experience-id="contextFirst"]')
          .boundingBox()
        assert(Math.abs(contextBox.width - contextGrid.width) < 1)
        const otherBefore = await page.evaluate(() => window.currentState.other)
        await contextInput.fill('42')
        await page.waitForFunction(() => window.currentState.amount === 42)
        assert.equal(await page.evaluate(() => window.currentState.other), otherBefore)
        await page.screenshot({
          path: `${out}/${width}-${colorScheme}-${min}-context.png`,
          fullPage: true,
        })
        await contextInput.evaluate((el) => (window.retainedContextInput = el))
        await contextInput.fill('bad')
        await contextInput.press('Escape')
        const contextFix = page.getByRole('button', {
          name: '修正输入：对象甲 · 完整较长身份 · 费用',
          exact: true,
        })
        assert(await contextFix.evaluate((el) => el === document.activeElement))
        await contextFix.click()
        assert.equal(await contextInput.inputValue(), 'bad')
        assert(await contextInput.evaluate((el) => el === window.retainedContextInput))
        await contextInput.fill('42')
        await contextInput.press('Escape')
        await contextB.click()
        const secondGroup = page.getByRole('group', { name: '编辑：对象乙 · 费用', exact: true })
        await secondGroup.locator('input').fill('43')
        await page.waitForFunction(() => window.currentState.other === 43)
        assert.equal(await page.evaluate(() => window.currentState.amount), 42)
        await secondGroup.getByRole('button', { name: '收起编辑', exact: true }).click()
        assert(await contextB.evaluate((el) => el === document.activeElement))
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        )
        assert.deepEqual(errors, [])
        report.push({
          browser: browserName,
          width,
          colorScheme,
          min,
          objectReadWidth: before.width,
          objectEditWidth: gridBox.width,
          unitHeight: unit.height,
          passed: true,
        })
        await page.close()
      }
    }
  }
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2))
  console.log(`${browserName}: ${report.length} readable-grid scenarios passed`)
} finally {
  await browser.close()
}
