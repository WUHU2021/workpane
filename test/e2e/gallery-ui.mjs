import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { preview } from 'vite'

const server = await preview({
  configFile: 'web/gallery/vite.config.js',
  base: '/workpane/',
  preview: { host: '127.0.0.1', port: 0 },
})
const url = new URL('/workpane/', server.resolvedUrls.local[0])
const engine = process.env.GALLERY_BROWSER === 'webkit' ? webkit : chromium
const blocked = []
const pageErrors = []

async function openGallery(browser) {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 844 } })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('**/*', (route) => {
    const target = new URL(route.request().url())
    if (
      target.origin !== url.origin ||
      !target.pathname.startsWith(url.pathname) ||
      target.pathname.includes('/api/')
    ) {
      blocked.push(target.href)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(url.href)
  return page
}

async function checkTransformer(page, total) {
  await page
    .locator('[data-experience-id="metrics"]')
    .getByText(String(total), { exact: true })
    .waitFor()
}

async function checkQuoteComparison(page) {
  await page.getByRole('button', { name: 'Quote comparison' }).click()
  const initial = page.getByText('Choose Corner Print for Friday pickup', { exact: true })
  await initial.waitFor()
  if (process.env.GALLERY_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.GALLERY_SCREENSHOTS, 'quote-comparison.png') })
  }
  await page.locator('[data-experience-id="budget"] input').fill('150')
  const changed = page.getByText('No on-time quote fits the budget', { exact: true })
  await changed.waitFor()
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await initial.waitFor()
  await page.locator('[data-experience-id="budget"] input').fill('150')
  await changed.waitFor()
  await page.reload()
  await initial.waitFor()
}

let browser
try {
  if (process.env.GALLERY_SCREENSHOTS) {
    await mkdir(process.env.GALLERY_SCREENSHOTS, { recursive: true })
  }
  browser = await engine.launch({ executablePath: process.env.GALLERY_BROWSER_EXECUTABLE })
  const page = await openGallery(browser)
  await page.getByRole('heading', { name: 'Try Workpane' }).waitFor()
  await checkTransformer(page, 12)
  if (process.env.GALLERY_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.GALLERY_SCREENSHOTS, 'transformer.png') })
  }
  await page.getByRole('slider', { name: 'Encoder layers' }).press('ArrowRight')
  await checkTransformer(page, 13)
  const secondVisitor = await openGallery(browser)
  await checkTransformer(secondVisitor, 12)
  await secondVisitor.close()
  await page.reload()
  await checkTransformer(page, 12)
  await page.setViewportSize({ width: 320, height: 700 })
  await checkQuoteComparison(page)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('link', { name: '简体中文' }).click()
  await page.getByRole('heading', { name: '试用 Workpane' }).waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
  assert.deepEqual(blocked, [], 'Gallery only loads files from its static deployment path')
  assert.deepEqual(pageErrors, [])
  console.log(
    'Gallery renders both examples, isolates visitors, resets on reload and loads without a Workpane API.',
  )
} finally {
  await browser?.close()
  await new Promise((resolve, reject) => {
    server.httpServer.close((error) => (error ? reject(error) : resolve()))
  })
}
