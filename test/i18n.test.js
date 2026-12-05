import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { experienceServer } from './helpers/experience-server.js'

test('UI catalogs agree on keys and interpolation arguments', async () => {
  const catalog = async (name) =>
    JSON.parse(await readFile(new URL('../web/locales/' + name + '.json', import.meta.url)))
  const [zh, en] = await Promise.all([catalog('zh-CN'), catalog('en-US')])
  assert.deepEqual(Object.keys(en), Object.keys(zh))
  for (const [key, text] of Object.entries(zh)) {
    const placeholders = (value) => (value.match(/\{\d+\}/g) || []).sort()
    assert.deepEqual(placeholders(en[key]), placeholders(text), key)
    assert.doesNotMatch(en[key], /[\p{Script=Han}▁]/u, key)
  }
})

test(
  'switches both directions from settings and retains the preference and original content',
  { timeout: 35_000 },
  async (t) => {
    const fixture = await experienceServer(t)
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const faults = []
    page.on('pageerror', (error) => faults.push(error.message))
    const record = await fixture.ok('/api/workspaces', { title: '用户原文' })
    await page.goto(fixture.origin + '/settings')
    await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
    await page.getByRole('combobox', { name: '语言' }).selectOption('en-US')
    await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'en-US')
    assert.equal(await page.getByRole('combobox', { name: 'Language' }).inputValue(), 'en-US')
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Tasks' })
      .click()
    await page.getByRole('heading', { name: 'Tasks', exact: true }).waitFor()
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Notifications' })
      .click()
    await page.getByRole('heading', { name: 'Notifications', exact: true }).waitFor()
    await page.goto(fixture.origin + '/workspaces')
    await page.getByRole('button', { name: record.title, exact: true }).waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'en-US')
    await page.goto(fixture.origin + '/settings')
    await page.getByRole('combobox', { name: 'Language' }).selectOption('zh-CN')
    await page.getByRole('heading', { name: '设置', exact: true }).waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    assert.deepEqual(faults, [])
  },
)
