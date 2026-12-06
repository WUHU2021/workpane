import { build, preview } from 'vite'
import { chromium, webkit } from 'playwright'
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
const isWebKit = process.env.EXPERIENCE_BROWSER === 'webkit'
const executablePath = isWebKit ? process.env.EXPERIENCE_WEBKIT_EXECUTABLE : undefined
const browser = await (isWebKit ? webkit : chromium).launch({ executablePath })
const fixtureUrl = new URL(
  'test/e2e/experience-calculation-input.html',
  server.resolvedUrls.local[0],
)

function observeLayout(node) {
  node.focus({ preventScroll: true })
  window.scrollBy(0, node.getBoundingClientRect().top - 170)
  const graphic = document.querySelector('[data-experience-id="diagram"] svg')
  window.originalGraphic = graphic
  const snapshot = () => ({
    scroll: window.scrollY,
    height: document.documentElement.scrollHeight,
    visible: getComputedStyle(graphic).visibility === 'visible',
    sameGraphic: graphic === document.querySelector('[data-experience-id="diagram"] svg'),
    focused: node === document.activeElement,
  })
  window.layoutBefore = snapshot()
  const documentRoot = document.querySelector('.experience-document')
  const observer = new MutationObserver(() => {
    if (documentRoot.getAttribute('aria-busy') === 'true') {
      window.pendingLayout = { busy: 'true', ...snapshot() }
      observer.disconnect()
    }
  })
  observer.observe(documentRoot, { attributes: true, attributeFilter: ['aria-busy'] })
}

async function readCalculationDiagnostics(page) {
  return page.evaluate(() => ({
    preview: window.__workpaneExperiencePreview,
    pendingLayout: window.pendingLayout,
  }))
}

async function checkStableRecalculation() {
  const page = await browser.newPage({ viewport: { width: 320, height: 440 } })
  try {
    await page.goto(fixtureUrl.href + '?layout=after')
    const slider = page.getByRole('slider', { name: 'Encoder layers' })
    const output = page.locator('[data-experience-id="diagram"] svg')
    const grid = page.locator('[data-experience-id="settings"] .experience-grid')
    await output.getByText('× 6', { exact: true }).first().waitFor()
    assert.equal(await grid.evaluate((element) => getComputedStyle(element).gap), '8px')
    await slider.evaluate(observeLayout)
    await page.keyboard.press('ArrowRight')
    // The SVG layer label uses the input directly, while the metrics use the worker result.
    await page.locator('[data-experience-id="metrics"]').getByText('13', { exact: true }).waitFor()
    await output.getByText('× 7', { exact: true }).waitFor()
    const { layoutBefore, pendingLayout } = await page.evaluate(() => ({
      layoutBefore: window.layoutBefore,
      pendingLayout: window.pendingLayout,
    }))
    assert(
      layoutBefore.scroll > 0 && layoutBefore.visible && layoutBefore.focused,
      'start with a scrolled viewport, visible figure, and focused slider',
    )
    assert.deepEqual(pendingLayout, { busy: 'true', ...layoutBefore })
    assert.deepEqual(
      await output.evaluate((element) => [
        window.scrollY,
        document.documentElement.scrollHeight,
        getComputedStyle(element).visibility,
        element === window.originalGraphic,
      ]),
      [layoutBefore.scroll, layoutBefore.height, 'visible', true],
    )
    assert(await slider.evaluate((node) => node === document.activeElement))
    await page.screenshot({ path: `${out}/${isWebKit ? 'webkit' : 'chromium'}-stable.png` })
  } catch (error) {
    console.error(await readCalculationDiagnostics(page))
    throw error
  } finally {
    await page.close()
  }
}
try {
  await checkStableRecalculation()
  for (const width of isWebKit ? [] : [390, 1280]) {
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
      const supporting = page.locator('[data-experience-id="supporting"]')
      assert.equal(
        await supporting.evaluate((element) =>
          Math.round(
            element.getBoundingClientRect().top -
              element.previousElementSibling.getBoundingClientRect().bottom,
          ),
        ),
        12,
      )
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
  console.log('Passed stable recalculation.')
  if (!isWebKit) {
    console.log(
      'Passed invalid-input and recovery scenarios in four viewport and theme configurations.',
    )
  }
} finally {
  await browser.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
  rmSync(buildDir, { recursive: true, force: true })
}
