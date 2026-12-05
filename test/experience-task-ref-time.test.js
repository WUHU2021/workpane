import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, webkit } from 'playwright'
import { experienceCaptureRenderer } from '../src/experience/capture-renderer.js'
import { FORMAT, RUNTIME, CATALOG } from '../src/experience/catalog.js'

const artifact = {
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  program: 'root = TaskRef("clock")',
  stateSchema: { version: 1, fields: [] },
  sources: [{ id: 'clock', type: 'task', taskId: 'clock-task' }],
  actions: [],
  assets: [],
  designBrief: {
    readerGoal: 'Read deadline in device time',
    consequence: 'Avoid wrong appointment date',
    firstScreen: 'Authoritative time',
  },
}
const timed = (due, until) => ({
  due: { type: 'time', when: { local: due.slice(0, 16), zone: 'UTC' } },
  dueAt: Date.parse(due),
  deferred: { local: until.slice(0, 16), zone: 'UTC' },
  deferUntil: Date.parse(until),
})
const cases = [
  {
    id: 'winter-pst',
    zone: 'America/Los_Angeles',
    ...timed('2027-01-10T07:30:00Z', '2027-01-10T09:00:00Z'),
    expected: ['截止 1月9日 23:30 PST', '延期至 1月10日 01:00 PST'],
  },
  {
    id: 'summer-pdt',
    zone: 'America/Los_Angeles',
    ...timed('2027-07-10T07:30:00Z', '2027-07-10T09:00:00Z'),
    expected: ['截止 7月10日 00:30 PDT', '延期至 7月10日 02:00 PDT'],
  },
  {
    id: 'tokyo-next-day',
    zone: 'Asia/Tokyo',
    ...timed('2027-01-10T20:30:00Z', '2027-01-10T23:00:00Z'),
    expected: ['截止 1月11日 05:30 GMT+9', '延期至 1月11日 08:00 GMT+9'],
  },
  {
    id: 'date-only-west',
    zone: 'America/Los_Angeles',
    due: { type: 'date', date: '2027-01-10', zone: 'Pacific/Kiritimati' },
    expected: ['截止 2027-01-10'],
  },
  {
    id: 'date-only-east',
    zone: 'Asia/Tokyo',
    due: { type: 'date', date: '2027-01-10', zone: 'America/Los_Angeles' },
    expected: ['截止 2027-01-10'],
  },
  {
    id: 'missing-instant',
    zone: 'UTC',
    due: { type: 'time', when: { local: '2027-01-10T07:30', zone: 'America/Los_Angeles' } },
    deferred: { local: '2027-01-10T09:00', zone: 'America/Los_Angeles' },
    expected: ['截止 时间待核实', '延期至 时间待核实'],
  },
]

test('TaskRef production capture converts authoritative instants to device zone, preserving date-only deadlines', async () => {
  const report = []
  const out = process.env.TASKREF_TIME_EVIDENCE
  if (out) {
    mkdirSync(out, { recursive: true })
  }
  for (const browserName of (process.env.TASKREF_TIME_BROWSERS || 'chromium').split(',')) {
    let zone = 'UTC'
    let text = ''
    const renderer = experienceCaptureRenderer(process.env.EXPERIENCE_CAPTURE_DIST || 'dist', {
      launch: async () => {
        const browser = await (browserName === 'webkit'
          ? webkit.launch({
              executablePath:
                process.env.WEBKIT_EXECUTABLE ||
                '/tmp/workpane-webkit-browser/webkit-2388/pw_run.sh',
            })
          : chromium.launch())
        const newContext = browser.newContext.bind(browser)
        browser.newContext = async (options) => {
          const context = await newContext({ ...options, timezoneId: zone })
          const newPage = context.newPage.bind(context)
          context.newPage = async () => {
            const page = await newPage()
            const screenshot = page.screenshot.bind(page)
            page.screenshot = async (options) => {
              text = await page.locator('.experience-task-ref').innerText()
              return screenshot(options)
            }
            return page
          }
          return context
        }
        return browser
      },
    })
    try {
      for (const c of cases) {
        zone = c.zone
        const { id, zone: deviceZone, expected, ...times } = c
        const task = {
          id: 'clock-task',
          title: '核实进入时间',
          state: 'open',
          version: 1,
          ...times,
        }
        const result = await renderer.render({
          document: {
            artifact,
            reference: {},
            resources: [],
            tasks: { 'clock-task': task },
            sourceHash: c.id,
          },
          input: {
            width: 390,
            height: 844,
            theme: 'light',
            palette: 'forest',
            locale: 'zh-CN',
            scrollY: 0,
            actions: [],
          },
        })
        for (const expected of c.expected) {
          assert(text.includes(expected), `${browserName}/${c.id}: ${text} missing ${expected}`)
        }
        assert(
          !text.includes('America/') && !text.includes('Asia/') && !text.includes('Pacific/'),
          text,
        )
        if (c.id.startsWith('date-only')) {
          assert(!/PST|PDT|GMT|UTC/.test(text), text)
        }
        assert.equal(result.captures[0].horizontalOverflow, false)
        assert.equal(result.diagnostics.blockedRequests, 0)
        report.push({
          browser: browserName,
          id: c.id,
          zone,
          text,
          build: result.build,
          passed: true,
        })
        if (out) {
          writeFileSync(
            `${out}/${browserName}-${c.id}.jpg`,
            Buffer.from(result.captures[0].data, 'base64'),
          )
        }
      }
    } finally {
      await renderer.close()
    }
  }
  if (out) {
    writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2))
  }
})
