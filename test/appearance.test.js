import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { experienceServer } from './helpers/experience-server.js'

async function expectAppearance(page, scheme, canvas) {
  await page.waitForFunction(
    ([mode, color]) => {
      const style = getComputedStyle(document.documentElement)
      return style.colorScheme === mode && style.getPropertyValue('--canvas').trim() === color
    },
    [scheme, canvas],
  )
  assert.deepEqual(
    await page
      .locator('meta[name="theme-color"]')
      .evaluateAll((tags) => tags.map((tag) => tag.content)),
    [canvas, canvas],
  )
}

async function expectEqualSegments(mode) {
  assert.ok(await mode.evaluate((element) => element.scrollWidth <= element.clientWidth))
  const widths = await mode
    .getByRole('button')
    .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().width))
  assert.ok(Math.max(...widths) - Math.min(...widths) < 1)
}

test(
  'display mode overrides the device, preserves the palette, and syncs across tabs',
  { timeout: 35000 },
  async (t) => {
    const fixture = await experienceServer(t)
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const context = await browser.newContext({
      viewport: { width: 320, height: 700 },
      colorScheme: 'light',
    })
    const page = await context.newPage()
    const settings = fixture.origin + '/settings'
    await page.goto(settings)
    const mode = page.getByRole('group', { name: '显示模式' })
    const system = mode.getByRole('button', { name: '跟随系统' })
    const light = mode.getByRole('button', { name: '浅色' })
    const dark = mode.getByRole('button', { name: '深色' })
    await system.waitFor()
    assert.equal(await system.getAttribute('aria-pressed'), 'true')
    await expectEqualSegments(mode)
    await dark.click()
    await expectAppearance(page, 'dark', '#201a20')
    await page.getByRole('radio', { name: '松绿' }).check()
    await expectAppearance(page, 'dark', '#17251e')

    const second = await context.newPage()
    await second.goto(settings)
    await expectAppearance(second, 'dark', '#17251e')
    await second.reload()
    assert.equal(
      await second.getByRole('button', { name: '深色' }).getAttribute('aria-pressed'),
      'true',
    )
    await page.emulateMedia({ colorScheme: 'dark' })
    await light.click()
    await expectAppearance(page, 'light', '#eef4ee')
    await expectAppearance(second, 'light', '#eef4ee')

    await light.press('ArrowLeft')
    await expectAppearance(page, 'dark', '#17251e')
    assert.equal(await system.getAttribute('aria-pressed'), 'true')
    await page.emulateMedia({ colorScheme: 'light' })
    await expectAppearance(page, 'light', '#eef4ee')
  },
)
