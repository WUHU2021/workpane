import { build, preview } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
process.env.NODE_ENV = 'production'
const out = process.env.EXPERIENCE_UI_ARTIFACTS || '/tmp/workpane-calculation-input-ui'
mkdirSync(out, { recursive: true })
const buildDir = mkdtempSync(join(tmpdir(), 'workpane-input-build-'))
await build({
  configFile: false,
  root: process.cwd(),
  logLevel: 'warn',
  build: {
    outDir: buildDir,
    emptyOutDir: true,
    rollupOptions: { input: 'test/e2e/experience-calculation-input.html' },
  },
})
const server = await preview({
  configFile: false,
  root: process.cwd(),
  build: { outDir: buildDir },
  preview: { host: '127.0.0.1', port: 0 },
})
const browser = await chromium.launch()
try {
  for (const width of [390, 1280]) {
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(server.resolvedUrls.local[0] + 'test/e2e/experience-calculation-input.html')
      await page
        .getByText('Computed: 88', { exact: true })
        .waitFor({ timeout: 15000 })
        .catch(async (e) => {
          console.log(await page.locator('body').innerText(), errors)
          throw e
        })
      await page.locator('[data-experience-id="editor:edit"]').click()
      const field = page.locator('[data-experience-id="amount"] input')
      for (const raw of ['', 'bad']) {
        await field.evaluate((el) => {
          window.inputElement = el
          el.dataset.marker = 'original'
        })
        await field.fill(raw)
        await page.waitForFunction(
          () => window.__workpaneExperiencePreview.calculationStatus === 'blocked',
        )
        await page.waitForTimeout(100)
        assert.equal(await field.inputValue(), raw, await page.locator('body').innerText())
        assert(await field.isVisible())
        assert.equal(await field.evaluate((el) => el === window.inputElement), true)
        assert.equal(await page.getByText('Computed: 88', { exact: true }).isVisible(), false)
        const visible = await page.locator('.experience-document').innerText()
        assert(!visible.includes('88'), visible)
        assert(visible.includes('计算暂不可用'))
        assert(visible.includes('Independent note'))
        assert(await page.locator('[data-experience-id="optional"] input').isVisible())
        assert.equal(await page.getByRole('button', { name: '保存更改', exact: true }).count(), 0)
      }
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-invalid.png` })
      await page.getByRole('button', { name: '收起编辑', exact: true }).first().click()
      await page.locator('[data-experience-id="editor:edit"]').click()
      assert.equal(await field.inputValue(), 'bad')
      await field.fill('0')
      await page.getByText('Computed: -12', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => window.currentState.amount), 0)
      assert.equal(await field.inputValue(), '0')
      const nullable = page.locator('[data-experience-id="optional"] input')
      await nullable.fill('5')
      await page.getByText('Computed: -7', { exact: true }).waitFor()
      await nullable.fill('')
      await page.getByText('Computed: -12', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => window.currentState.optional), null)
      assert.deepEqual(errors, [])
      await page.screenshot({ path: `${out}/${width}-${colorScheme}-restored.png` })
      await page.close()
    }
  }
  console.log(
    'Passed required blank/invalid, stale display suppression, zero and nullable recovery in four viewport/theme configurations.',
  )
} finally {
  await browser.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
  rmSync(buildDir, { recursive: true, force: true })
}
