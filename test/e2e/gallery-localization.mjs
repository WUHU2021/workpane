import assert from 'node:assert/strict'
import { demoIds } from '../../web/gallery/sample-data/ids.js'
import { createDemoData } from '../../web/gallery/sample-data/index.js'

const titles = {
  'en-US': ['Tutorial', 'Travel planning', 'Rental management'],
  'zh-CN': ['互动教程', '旅行计划', '房租管理'],
}

export function checkDemoFixtures() {
  const english = createDemoData('en-US')
  const chinese = createDemoData('zh-CN')
  const ids = ({ workspaces, contents, tasks, plans, notices }) =>
    [...workspaces, ...contents, ...tasks, ...plans, ...notices].map(({ id }) => id)
  const englishIds = new Set(ids(english))
  assert.ok(
    ids(chinese).every((id) => !englishIds.has(id)),
    'Each language has its own demo data',
  )
  assert.deepEqual(
    english.workspaces.map(({ title }) => title),
    titles['en-US'],
  )
  assert.deepEqual(
    chinese.workspaces.map(({ title }) => title),
    titles['zh-CN'],
  )
}

const text = (page, label) =>
  page.getByText(label, { exact: true }).filter({ visible: true }).first()
const navigate = (page, label) =>
  page.locator('.mobile-shell-links').getByRole('link', { name: label, exact: true }).click()

async function checkWorkspaceDirectory(page, locale, label) {
  await navigate(page, label)
  await text(page, titles[locale][2]).waitFor()
  const rows = page.locator('.workspace-list-row .workspace-open strong')
  assert.deepEqual((await rows.allTextContents()).sort(), [...titles[locale]].sort())
}

async function openPdf(page, label, filename, capture) {
  await text(page, label).click()
  await page.locator('.file-pdf canvas').first().waitFor({ timeout: 15000 })
  await capture(page, filename)
}

async function checkChineseTravel(page, capture) {
  await text(page, '旅行计划').click()
  await text(page, '落实班夫住宿和滑雪接驳').waitFor()
  await capture(page, 'travel-overview-zh')
  await text(page, '打开跨年计划').click()
  await text(page, '住宿要可退，也要赶得上滑雪接驳').waitFor()
  await text(page, '雪场接驳').click()
  await text(page, 'C$78').waitFor()
  await text(page, '车票与试算依据').click()
  await openPdf(page, '打开列车与接驳行程单 PDF', 'gallery-travel-zh-pdf', capture)
}

async function checkChineseRentals(page, capture) {
  await navigate(page, '首页')
  await text(page, '房租管理').click()
  await text(page, '交接前补齐最后一扇百叶窗').waitFor()
  await capture(page, 'rentals-overview-zh')
  await text(page, '哈利法克斯').click()
  await page.getByRole('textbox', { name: /银行实际入账/ }).fill('1840')
  await text(page, '金额吻合').waitFor()
  await text(page, '维修').click()
  await text(page, '维修依据').click()
  await openPdf(page, '打开示例维修报价', 'gallery-estimate-zh-pdf', capture)
  const { spaces, pages } = demoIds('zh-CN')
  const desk = new URL(page.url())
  desk.hash = `/w/${spaces.rentals}?content=${pages.rentals}`
  await page.goto(desk.href)
  await text(page, '渥太华').click()
  await text(page, '交接').click()
  await openPdf(page, '打开交接清单 PDF', 'gallery-handoff-zh-pdf', capture)
}

export async function checkGalleryLocalization(page, url, capture) {
  await checkWorkspaceDirectory(page, 'en-US', 'Workspace')
  await navigate(page, 'Settings')
  await page.getByRole('combobox', { name: 'Language' }).selectOption('zh-CN')
  await page.waitForURL((current) => current.searchParams.get('lang') === 'zh-CN')
  await navigate(page, '首页')
  await text(page, '旅行计划').waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
  await capture(page, 'gallery-home-zh')
  await checkWorkspaceDirectory(page, 'zh-CN', '工作空间')
  await text(page, '互动教程').click()
  assert.match(page.url(), new RegExp(demoIds('zh-CN').spaces.tutorial))
  const directory = page.locator('aside.library')
  await directory.getByRole('button', { name: '工作空间主页', exact: true }).click()
  await text(page, '交叉').click()
  await text(page, '交叉注意力：查询 Q 来自解码器，键 K 和值 V 来自编码器输出。').waitFor()
  await navigate(page, '首页')
  await checkChineseTravel(page, capture)
  await checkChineseRentals(page, capture)
  await navigate(page, '任务')
  await text(page, '核对哈利法克斯租金到账').waitFor()
  await navigate(page, '通知')
  await text(page, '维修报价待查看').waitFor()
  await page.goto(new URL('/workpane/?lang=zh-CN#/files/demo', url).href)
  await text(page, '落基山接驳示意图.png').click()
  await page.waitForFunction(() => document.querySelector('.file-media img')?.naturalWidth > 0)
  await capture(page, 'gallery-file-zh')
  const settings = new URL('/workpane/?lang=zh-CN#/settings', url)
  await page.goto(settings.href)
  await page.getByRole('combobox', { name: '语言' }).selectOption('en-US')
  await page.waitForURL((current) => current.searchParams.get('lang') === 'en-US')
  await checkWorkspaceDirectory(page, 'en-US', 'Workspace')
  await checkPublicLinks(page, url)
}

async function checkPublicLinks(page, url) {
  const legacyQuote = new URL(url)
  legacyQuote.searchParams.set('example', 'quote-comparison')
  await page.goto(legacyQuote.href)
  await text(page, 'Corner Print').waitFor()
  await page.getByRole('textbox', { name: /Budget/ }).fill('100')
  await page
    .getByText(/No on-time quote fits the budget/)
    .first()
    .waitFor()
  await page.goto(new URL('/workpane/?lang=zh-CN', url).href)
  await text(page, '互动教程').click()
  await text(page, 'Transformer 架构').waitFor()
}
