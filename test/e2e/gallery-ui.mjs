import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { preview } from 'vite'
import { checkDemoFixtures, checkGalleryLocalization } from './gallery-localization.mjs'

checkDemoFixtures()

const externalOrigin = process.env.GALLERY_URL
const server = externalOrigin
  ? null
  : await preview({
      configFile: 'web/gallery/vite.config.js',
      base: '/workpane/',
      preview: { host: '127.0.0.1', port: 0 },
    })
const url = new URL('/workpane/?lang=en-US', externalOrigin ?? server.resolvedUrls.local[0])
const engine = process.env.GALLERY_BROWSER === 'webkit' ? webkit : chromium
const screenshots = process.env.GALLERY_SCREENSHOTS
const errors = []

function observe(page) {
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('crash', () => errors.push('Browser page crashed at ' + page.url()))
  page.on('request', (request) => {
    const target = new URL(request.url())
    if (target.protocol === 'blob:' || target.protocol === 'data:') {
      return
    }
    if (
      target.origin !== url.origin ||
      !target.pathname.startsWith('/workpane/') ||
      target.pathname.includes('/api/')
    ) {
      errors.push('Unexpected network request: ' + request.url())
    }
  })
  page.on('response', (response) => {
    if (response.status() >= 400) {
      errors.push(response.status() + ' ' + response.url())
    }
  })
}

async function capture(page, file) {
  if (screenshots) {
    await page.screenshot({ path: join(screenshots, file + '.png') })
  }
}

const clickText = (page, text) =>
  page.getByText(text, { exact: true }).filter({ visible: true }).first().click()
const visible = (page, text) =>
  page.getByText(text, { exact: true }).filter({ visible: true }).first().waitFor()
const nav = (page, label) =>
  page
    .getByRole('navigation', { name: /^Main Navigation$/i })
    .getByRole('link', { name: label, exact: true })
    .click()
const metric = (page, value) =>
  page.locator('[data-experience-id="metrics"]').getByText(String(value), { exact: true }).waitFor()

async function exploreTravel(page) {
  await clickText(page, 'Travel planning')
  await visible(page, 'Settle the Banff stay and shuttle')
  await capture(page, 'travel-mobile')
  await clickText(page, 'International')
  await clickText(page, 'Open full plan')
  await visible(page, 'Make the train after Schiphol arrival')
  await page.getByRole('slider', { name: 'Outbound time needed' }).press('End')
  await visible(page, 'Neither train has enough margin')
  await clickText(page, 'Return')
  await visible(page, 'The earlier airport train offers more margin')
  await capture(page, 'travel-transfer')
  await clickText(page, 'Open supporting documents')
  await visible(page, 'Matching records: 10')
  await page.getByRole('textbox', { name: 'Search documents' }).fill('FN-312')
  await visible(page, 'Matching records: 1')
  await visible(page, 'Fernie lodging refund')
  await capture(page, 'travel-archive')
  await clickText(page, 'View PDF')
  await page.locator('.file-pdf canvas').first().waitFor({ timeout: 15000 })
  await capture(page, 'travel-pdf')
}

async function exploreRentals(page) {
  await nav(page, 'Home')
  await clickText(page, 'Rental management')
  await visible(page, 'Finish the last fitting before handoff')
  await capture(page, 'rentals-mobile')
  await clickText(page, 'Halifax')
  const deposit = page.getByRole('textbox', { name: /Actual bank deposit/ })
  await deposit.fill('1840')
  await visible(page, 'Amount matches')
  await deposit.fill('1730')
  await visible(page, 'Short payment or split deposit')
  await capture(page, 'rentals-reconciliation')
  await clickText(page, 'Water')
  await visible(page, 'Reconcile the new water statement')
  await clickText(page, 'Renewals')
  await visible(page, 'Confirm the final signed renewal')
  await clickText(page, 'Ottawa')
  await clickText(page, 'Assume frame measurements are confirmed')
  await clickText(page, 'Assume the matching blind is purchased')
  await page.getByRole('textbox', { name: /Candidate date/ }).fill('2028-01-18')
  await visible(page, 'Proposed visit: 2028-01-18')
  await clickText(page, 'Handoff')
  await page.getByRole('textbox', { name: /Trial move-in date/ }).fill('2028-01-28')
  await visible(page, 'Days ahead of the lease: 5')
  await capture(page, 'rentals-handoff')
  await clickText(page, 'Utilities')
  await visible(page, 'Send a verified utility checklist')
  await clickText(page, 'Payments')
  await page.getByRole('textbox', { name: /Actual first rent received/ }).fill('2165.40')
  await visible(page, 'Amount matches')
}

async function checkEnglishTutorial(page) {
  await page.setViewportSize({ width: 320, height: 700 })
  await visible(
    page,
    'Read the source sequence from bottom to top. The decoder uses the encoder output to predict the next token.',
  )
  await clickText(page, 'Encoder')
  await visible(
    page,
    'Encoder: self-attention connects the input tokens. The feed-forward network transforms their features.',
  )
  await clickText(page, 'Cross-attn')
  await visible(
    page,
    'Cross-attention: queries come from the decoder. Keys and values come from the encoder output.',
  )
  await clickText(page, 'Decoder')
  await visible(
    page,
    'Decoder: masked self-attention sees only the current and earlier tokens. Cross-attention then reads the encoder output.',
  )
  await clickText(page, 'All')
  const mode = page.locator('[data-experience-id="mode"]')
  assert.ok(await mode.evaluate((element) => element.scrollWidth <= element.clientWidth))
  assert.doesNotMatch(await page.locator('.pane').first().textContent(), /\p{Script=Han}/u)
  await capture(page, 'tutorial-english-320')
  await page.setViewportSize({ width: 390, height: 844 })
}

async function resetGallery(page) {
  await Promise.all([
    page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame()),
    page.getByRole('button', { name: 'Reset', exact: true }).click(),
  ])
}

async function exploreTutorial(page) {
  await nav(page, 'Home')
  await clickText(page, 'Tutorial')
  await metric(page, 12)
  await checkEnglishTutorial(page)
  await page.getByRole('slider', { name: 'Encoder layers' }).press('ArrowRight')
  await metric(page, 13)
  const second = await page.context().newPage()
  observe(second)
  await second.goto(page.url())
  await metric(second, 12)
  await second.close()
  await resetGallery(page)
  await metric(page, 12)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: /^Workspace menu$/i }).click()
  await clickText(page, 'Side-by-side panes')
  await page.getByRole('button', { name: 'Open Contents to Pane 2' }).click()
  await clickText(page, 'Learning materials')
  await clickText(page, 'Transformer reading notes')
  const readingNotes = page
    .locator('.pane')
    .nth(1)
    .getByRole('heading', { name: 'Transformer reading notes' })
  await readingNotes.waitFor()
  await page
    .locator('.pane')
    .first()
    .getByRole('heading', { name: 'Transformer Architecture' })
    .first()
    .waitFor()
  const panels = page.locator('.panels.split-horizontal')
  for (const pane of await panels.locator('.pane').all()) {
    assert.ok(Math.abs((await pane.boundingBox()).height - (await panels.boundingBox()).height) < 1)
  }
  await capture(page, 'tutorial-split')
  await nav(page, 'Tasks')
  await nav(page, 'Workspace')
  await readingNotes.waitFor()
}

async function exploreShell(page) {
  await nav(page, 'Home')
  await nav(page, 'Tasks')
  await visible(page, 'Reconcile the Halifax deposit')
  await page.getByRole('button', { name: /Complete.*Reconcile the Halifax deposit/i }).click()
  await page
    .getByText(/Completed/)
    .last()
    .waitFor()
  await capture(page, 'tasks')
  await nav(page, 'Notifications')
  await visible(page, 'Repair estimate ready to review')
  await clickText(page, 'Repair estimate ready to review')
  await clickText(page, 'Mark as read')
  await capture(page, 'notifications')
  await nav(page, 'Settings')
  await page.getByRole('radio', { name: /Forest/i }).check()
  assert.equal(await page.locator('html').getAttribute('data-workpane-palette'), 'forest')
  await clickText(page, 'Device notifications')
  await visible(page, 'Device push is disabled in this demo.')
  await capture(page, 'settings')
}

async function manageWorkspace(page) {
  await nav(page, 'Workspace')
  await nav(page, 'Workspace')
  await page.getByRole('button', { name: 'Create Workspace' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Temporary demo workspace')
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await page
    .getByText('Temporary demo workspace', { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor()
  await nav(page, 'Home')
  await visible(page, 'Temporary demo workspace')
  await resetGallery(page)
  await page.getByText('Temporary demo workspace', { exact: true }).waitFor({ state: 'hidden' })
  await visible(page, 'Tutorial')
}

async function exploreFiles(page) {
  await page.goto(url.href + '#/files/demo')
  await clickText(page, 'Rockies transfer diagram.png')
  const img = page.locator('.file-media img')
  await img.waitFor()
  await page.waitForFunction(
    () => document.querySelector('.file-media img')?.naturalWidth > 0,
    null,
    { timeout: 15000 },
  )
  await capture(page, 'file-viewer')
  await page.goBack()
  if (!process.env.GALLERY_SKIP_VIDEO) {
    await clickText(page, 'Interactive comparisons.mp4')
    await page.waitForFunction(
      () => document.querySelector('.file-media video')?.readyState >= 1,
      null,
      { timeout: 15000 },
    )
    await page.goBack()
  }
  await clickText(page, 'Terminal connection notes.md')
  await visible(page, 'Terminal connection notes')
}

let browser
try {
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
  }
  browser = await engine.launch({ executablePath: process.env.GALLERY_BROWSER_EXECUTABLE })
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
  })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  observe(page)
  await page.goto(url.href)
  await visible(page, 'Travel planning')
  await capture(page, 'home-mobile')
  console.log('Checking travel and PDF preview')
  await exploreTravel(page)
  console.log('Checking property views')
  await exploreRentals(page)
  console.log('Checking Tutorial, state isolation and split view')
  await exploreTutorial(page)
  console.log('Checking tasks, notifications and appearance')
  await exploreShell(page)
  await manageWorkspace(page)
  console.log('Checking file and media viewers')
  await exploreFiles(page)
  await page.setViewportSize({ width: 320, height: 700 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(url.href)
  await visible(page, 'Travel planning')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await capture(page, 'home-dark')
  await checkGalleryLocalization(page, url, capture)
  assert.deepEqual(errors, [])
  console.log(
    'Gallery passes the app shell, three samples, tab isolation, tasks, notifications, appearance and file previews.' +
      (process.env.GALLERY_SKIP_VIDEO ? ' Video preview was skipped.' : ''),
  )
} catch (error) {
  const page = browser?.contexts().flatMap((context) => context.pages())[0]
  if (page && !page.isClosed()) {
    const body = await page
      .locator('body')
      .innerText({ timeout: 1500 })
      .catch(() => '')
    console.log(page.url(), body.slice(0, 2000), ...errors)
  }
  throw error
} finally {
  await browser?.close()
  if (server) {
    await new Promise((done, reject) =>
      server.httpServer.close((error) => (error ? reject(error) : done())),
    )
  }
}
