import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const base =
  process.env.EXPERIENCE_VISUAL_URL || 'http://127.0.0.1:8771/test/e2e/experience-visual.html'
const out = '/tmp/workpane-visual-controls'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
try {
  for (const width of [320, 390]) {
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        colorScheme,
        reducedMotion: 'reduce',
        timezoneId: 'America/Los_Angeles',
      })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(base)
      await page.getByRole('slider').waitFor()
      assert.equal(await page.getByRole('progressbar').count(), 2)
      assert.equal(await page.getByRole('progressbar').nth(1).getAttribute('value'), null)
      assert.equal(await page.locator('time').getAttribute('datetime'), '2026-12-04')
      assert.equal(await page.locator('time strong').innerText(), '04')
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.waitForTimeout(450)
      assert.equal(await page.getByRole('slider').inputValue(), '0')
      await page.getByRole('button', { name: '下一步' }).click()
      assert.equal(await page.getByRole('slider').inputValue(), '1')
      await page.getByRole('button', { name: '上一步' }).click()
      assert.equal(await page.getByRole('slider').inputValue(), '0')
      await page.getByRole('slider').focus()
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.getByRole('slider').inputValue(), '1')
      await page.evaluate(() => (window.rejectChanges = true))
      await page.getByRole('button', { name: '下一步' }).click()
      assert.equal(await page.getByRole('slider').inputValue(), '1')
      await page.evaluate(() => (window.rejectChanges = false))
      await page.getByRole('button', { name: '继续' }).click()
      await page.waitForTimeout(470)
      await page.getByRole('button', { name: '暂停' }).click()
      assert(Number(await page.getByRole('slider').inputValue()) > 1)
      await page.getByRole('button', { name: '重置' }).click()
      assert.equal(await page.getByRole('slider').inputValue(), '0')
      await page.screenshot({ path: `${out}/${width}-${colorScheme}.png`, fullPage: true })
      await page.getByRole('button', { name: '继续' }).click()
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await page.waitForTimeout(450)
      assert.equal(await page.getByRole('slider').inputValue(), '0')
      assert.equal(
        await page.getByRole('button', { name: '继续' }).getAttribute('aria-pressed'),
        'false',
      )
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: false })
      })
      await page.getByRole('button', { name: '继续' }).click()
      const count = await page.evaluate(() => {
        window.unmount()
        return window.updates
      })
      await page.waitForTimeout(450)
      assert.equal(await page.evaluate(() => window.updates), count)
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
  console.log(
    'Visual controls: 320/390 light/dark, keyboard, guards, playback, hidden/unmount all passed',
  )
} finally {
  await browser.close()
}
