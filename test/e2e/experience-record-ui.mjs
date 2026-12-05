import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const base =
  process.env.EXPERIENCE_RECORD_URL || 'http://127.0.0.1:8771/test/e2e/experience-record.html'
const out = '/tmp/workpane-record-controls'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
try {
  for (const width of [320, 390]) {
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(base)
      const amount = page.locator('[data-experience-id="amount"] input')
      const title = page.locator('[data-experience-id="title"] input')
      const day = page.locator('[data-experience-id="day"] input')
      const select = page.locator('[data-experience-id="category"] select')
      const checkbox = page.locator('[data-experience-id="active"] input')
      await amount.waitFor()
      assert.equal(await page.getByText('已填写', { exact: true }).count(), 0)
      assert.equal(await amount.getAttribute('aria-describedby'), null)
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      const untouched = await page.evaluate(() => window.currentState.$rows[1])
      await amount.fill('0')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].amount), 0)
      await amount.fill('')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].amount), null)
      await amount.fill('invalid')
      assert.equal(await amount.getAttribute('aria-invalid'), 'true')
      assert.equal(await page.evaluate(() => window.invalid.amount), true)
      await title.focus()
      assert.equal(await amount.inputValue(), 'invalid')
      await amount.fill('101')
      assert.equal(await amount.getAttribute('aria-invalid'), 'true')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].amount), null)
      await amount.fill('9.')
      assert.equal(await amount.inputValue(), '9.')
      assert(await amount.evaluate((el) => el === document.activeElement))
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].amount), 9)
      await title.fill('')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].title), '')
      assert.equal(await title.getAttribute('aria-describedby'), null)
      await title.fill('新名称')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].title), '新名称')
      await day.fill('2027-01-02')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].day), '2027-01-02')
      await select.selectOption('beta')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].category), 'beta')
      assert.equal(await checkbox.evaluate((el) => el.indeterminate), true)
      await checkbox.check()
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].active), true)
      await checkbox.uncheck()
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].active), false)
      assert.equal(await checkbox.getAttribute('aria-describedby'), null)
      await page.locator('[data-experience-id="active:clear"]').click()
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].active), null)
      await page.evaluate(() => (window.rejectChanges = true))
      await title.fill('rejected')
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].title), '新名称')
      assert.equal(await title.getAttribute('aria-invalid'), 'true')
      await page.evaluate(() => (window.rejectChanges = false))
      await title.fill('已修改')
      assert.equal(await page.locator('[data-experience-id="missing"] input').isDisabled(), true)
      assert.deepEqual(await page.evaluate(() => window.currentState.$rows[1]), untouched)
      assert.equal(await page.evaluate(() => window.currentState.$rows[0].id), 'a')
      await page.screenshot({ path: `${out}/${width}-${colorScheme}.png`, fullPage: true })
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
  console.log(
    'RecordField: 320/390 light/dark, scalar types, null/zero/raw invalid, guarded writes, stable rows passed',
  )
} finally {
  await browser.close()
}
