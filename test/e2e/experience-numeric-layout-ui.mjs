// First run npm run prepare:openui, then serve the repository with Vite.
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
const browserName = process.env.EXPERIENCE_BROWSER || 'chromium'
const base =
  process.env.EXPERIENCE_NUMERIC_URL ||
  'http://127.0.0.1:8817/test/e2e/experience-numeric-layout.html'
const out =
  process.env.EXPERIENCE_NUMERIC_ARTIFACTS || `/tmp/workpane-numeric-layout-${browserName}`
mkdirSync(out, { recursive: true })
const browser = await { chromium, webkit }[browserName].launch(
  browserName === 'webkit' && process.env.EXPERIENCE_WEBKIT_EXECUTABLE
    ? { executablePath: process.env.EXPERIENCE_WEBKIT_EXECUTABLE }
    : {},
)
const report = []
try {
  for (const width of [320, 390, 1280]) {
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(base)
      const input = (id) =>
        page.locator(`.experience-numeric-field[data-experience-id="${id}"] input`)
      await input('quantity').waitFor()
      for (const id of ['quantity', 'budget', 'events']) {
        const field = page.locator(`.experience-numeric-field[data-experience-id="${id}"]`)
        const label = await field.locator('label').boundingBox()
        const control = await input(id).boundingBox()
        assert(
          label.x + label.width <= control.x,
          'Full-width short field label and input should share a row',
        )
        assert(Math.abs(label.y + label.height / 2 - control.y - control.height / 2) < 2)
        assert(control.height >= 44)
        assert.equal(await input(id).evaluate((el) => getComputedStyle(el).fontSize), '16px')
        const labelFor = await field.locator('label').getAttribute('for')
        assert.equal(await input(id).getAttribute('id'), labelFor)
      }
      const firstBox = await input('quantity').boundingBox()
      const lastBox = await input('events').boundingBox()
      assert(
        lastBox.y + lastBox.height - firstBox.y < 180,
        'Three short parameters should not consume three stacked field blocks',
      )
      for (const id of ['narrowA', 'narrowB']) {
        const field = page.locator(`.experience-numeric-field[data-experience-id="${id}"]`)
        const label = await field.locator('label').boundingBox()
        const control = await input(id).boundingBox()
        assert((await field.boundingBox()).width < 180)
        assert(control.y >= label.y + label.height)
        assert(control.height >= 44)
      }
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-read.png`, fullPage: true })
      // Exact precision, null and zero semantics remain the responsibility of NumericInput.
      const amount = input('budget')
      await amount.fill('123456.78901')
      await amount.blur()
      await page.waitForFunction(() => window.currentState?.budget === 123456.78901)
      assert.equal(await amount.inputValue(), '123456.78901')
      assert(
        await amount.evaluate((el) => {
          const c = document.createElement('canvas').getContext('2d')
          const s = getComputedStyle(el)
          c.font = s.font
          return (
            c.measureText(el.value).width <=
            el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
          )
        }),
      )
      await page.screenshot({
        path: `${out}/${width}-${colorScheme}-precision.png`,
        fullPage: true,
      })
      await amount.fill('')
      await page.waitForFunction(() => window.currentState?.budget === null)
      const helpId = await amount.getAttribute('aria-describedby')
      assert(helpId)
      assert.equal(await page.locator(`[id="${helpId}"]`).innerText(), '未知（留空）')
      await amount.fill('0')
      await amount.blur()
      await page.waitForFunction(() => window.currentState?.budget === 0)
      assert.equal(await amount.inputValue(), '0')
      assert.equal(await amount.getAttribute('aria-describedby'), null)
      await amount.fill('not a number')
      await amount.blur()
      assert.equal(await amount.getAttribute('aria-invalid'), 'true')
      assert.equal(await amount.inputValue(), 'not a number')
      assert.equal(await page.evaluate(() => window.currentState.budget), 0)
      const errorId = await amount.getAttribute('aria-describedby')
      const error = page.locator(`[id="${errorId}"]`)
      assert(await error.isVisible())
      assert(
        (await error.boundingBox()).y >=
          (await amount.boundingBox()).y + (await amount.boundingBox()).height,
      )
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-invalid.png`, fullPage: true })
      await amount.fill('-0.125')
      await amount.blur()
      await page.waitForFunction(() => window.currentState?.budget === -0.125)
      assert.equal(await amount.getAttribute('aria-invalid'), null)
      // An editor is still the same mounted input; opening/closing retains invalid drafts.
      const trigger = page.locator('[data-experience-id="edit:edit"]')
      const editAmount = input('editAmount')
      await trigger.click()
      assert(await editAmount.evaluate((el) => el === document.activeElement))
      await page.evaluate(
        () =>
          (window.retainedNumeric = document.querySelector(
            '[data-experience-id="editAmount"] input',
          )),
      )
      await editAmount.fill('bad')
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-experience-id="editAmount"] input')
            ?.getAttribute('aria-invalid') === 'true',
      )
      await page.locator('[data-experience-id="edit:close"]').click()
      assert(await trigger.evaluate((el) => el === document.activeElement))
      await trigger.click()
      assert(
        await editAmount.evaluate(
          (el) => el === document.activeElement && el === window.retainedNumeric,
        ),
      )
      assert.equal(await editAmount.inputValue(), 'bad')
      await editAmount.fill('125.012345')
      await editAmount.blur()
      await page.waitForFunction(() => window.currentState?.editAmount === 125.012345)
      await page.locator('[data-experience-id="edit:close"]').click()
      assert(await trigger.evaluate((el) => el === document.activeElement))
      await trigger.click()
      assert.equal(await editAmount.inputValue(), '125.012345')
      await page.locator('[data-experience-id="panel:edit"]').click()
      assert(await input('panelAmount').evaluate((el) => el === document.activeElement))
      await input('panelAmount').fill('')
      await page.waitForFunction(() => window.currentState?.panelAmount === null)
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-edit.png`, fullPage: true })
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      )
      assert(
        await page
          .locator('.experience-numeric-layout')
          .evaluateAll((es) =>
            es
              .filter((el) => el.getClientRects().length)
              .every((el) => el.scrollWidth <= el.clientWidth + 1),
          ),
      )
      assert.deepEqual(errors, [])
      report.push({
        browser: browserName,
        width,
        colorScheme,
        threeParametersHeight: lastBox.y + lastBox.height - firstBox.y,
        passed: true,
      })
      await page.close()
    }
  }
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2))
  console.log(`${browserName}: ${report.length} numeric layout scenarios passed`)
} finally {
  await browser.close()
}
