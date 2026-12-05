import { experienceCaptureRenderer } from '../../src/experience/capture-renderer.js'
import { referenceFixtures } from '../../docs/examples/experience-reference-fixtures.js'
import { executeCalculations } from '../../src/experience/calculation-core.js'
import { chromium, webkit } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const out = process.env.MATRIX_OUT || '/tmp/workpane-reference-matrix'
await mkdir(out, { recursive: true })
const profiles = (process.env.MATRIX_PROFILES || '320:light,320:dark,390:light,390:dark')
  .split(',')
  .map((p) => {
    const [width, theme] = p.split(':')
    return { width: Number(width), theme }
  })
const reports = []
const fixtureHash = createHash('sha256').update(JSON.stringify(referenceFixtures)).digest('hex')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
for (const browserName of (process.env.MATRIX_BROWSERS || 'chromium,webkit').split(',')) {
  let snapshots = []
  let performanceReport = null
  let recoveryReport = null
  let currentFixture = null
  let browserVersion = null
  const renderer = experienceCaptureRenderer('dist', {
    launch: async () => {
      const browser = await (browserName === 'webkit'
        ? webkit.launch({
            executablePath: process.env.WEBKIT_EXECUTABLE || webkit.executablePath(),
          })
        : chromium.launch())
      browserVersion = browser.version()
      const newContext = browser.newContext.bind(browser)
      browser.newContext = async (options) => {
        const context = await newContext({
          ...options,
          timezoneId: process.env.MATRIX_TIMEZONE || 'UTC',
          ...(process.env.MATRIX_VIDEO
            ? { recordVideo: { dir: out + '/video', size: { width: 390, height: 844 } } }
            : {}),
        })
        const newPage = context.newPage.bind(context)
        context.newPage = async () => {
          const page = await newPage()
          const screenshot = page.screenshot.bind(page)
          if (process.env.MATRIX_DATE) {
            await page.clock.setFixedTime(new Date(process.env.MATRIX_DATE))
          }
          if (process.env.MATRIX_TIMEOUT) {
            const pattern = '**/experience-calculation-worker-*.js'
            await page.route(pattern, (route) =>
              route.fulfill({
                contentType: 'application/javascript',
                body: 'postMessage({type:"ready"});self.onmessage=()=>{}',
              }),
            )
            const goto = page.goto.bind(page)
            page.goto = async (...args) => {
              const response = await goto(...args)
              await page.waitForFunction(
                () =>
                  window.__workpaneExperiencePreview?.calculationError?.code ===
                  'CALCULATION_TIMEOUT',
              )
              const before = await page.evaluate(() => window.__workpaneExperiencePreview.state)
              await screenshot({ path: `${out}/${browserName}-timeout-recovery.png` })
              await page.unroute(pattern)
              const retry = page.getByRole('button', { name: '重试计算', exact: true })
              await retry.focus()
              await retry.press('Enter')
              await page.waitForFunction(
                () => window.__workpaneExperiencePreview?.calculationStatus === 'ready',
              )
              const after = await page.evaluate(() => window.__workpaneExperiencePreview.state)
              assert.deepEqual(after, before)
              recoveryReport = {
                code: 'CALCULATION_TIMEOUT',
                outerBudgetMs: 500,
                keyboardRetry: true,
                inputsPreserved: true,
              }
              return response
            }
          }
          page.screenshot = async (options) => {
            if (currentFixture.id === 'queue' && snapshots.length === 1) {
              const next = page.locator('[data-experience-id="clock:next"]')
              await next.focus()
              await next.press('Enter')
              await page.waitForFunction(
                () =>
                  window.__workpaneExperiencePreview?.calculationStatus === 'ready' &&
                  window.__workpaneExperiencePreview?.state?.clock === 7,
              )
              const previous = page.locator('[data-experience-id="clock:previous"]')
              await previous.focus()
              await previous.press('Enter')
              await page.waitForFunction(
                () =>
                  window.__workpaneExperiencePreview?.calculationStatus === 'ready' &&
                  window.__workpaneExperiencePreview?.state?.clock === 6,
              )
            }
            if (
              process.env.MATRIX_PERFORMANCE &&
              snapshots.length === 1 &&
              ['household', 'room'].includes(currentFixture.id)
            ) {
              const target = currentFixture.id === 'room' ? 'roomY' : 'host'
              const control = page.locator('[data-experience-id="' + target + '"] input').first()
              await page.evaluate(() => {
                window.__perf = { start: 0, gaps: [], running: true, last: performance.now() }
                document.addEventListener(
                  'input',
                  () => {
                    window.__perf.start = performance.now()
                  },
                  { capture: true },
                )
                const frame = (t) => {
                  if (!window.__perf.running) {
                    return
                  }
                  window.__perf.gaps.push(t - window.__perf.last)
                  window.__perf.last = t
                  requestAnimationFrame(frame)
                }
                requestAnimationFrame(frame)
              })
              const samples = []
              for (let i = 0; i < 50; i++) {
                const value = target === 'roomY' ? (i % 2 ? '1.15' : '0.3') : 'Mia-' + i
                await control.fill(value)
                await control.blur()
                await page.waitForFunction(
                  ({ target, value }) => {
                    const x = window.__workpaneExperiencePreview
                    const s = x?.state
                    return (
                      x?.calculationStatus === 'ready' &&
                      (target === 'roomY'
                        ? s?.furnitureB?.find((r) => r.id === 'sofa')?.y === Number(value)
                        : s?.host === value)
                    )
                  },
                  { target, value },
                )
                samples.push(
                  await page.evaluate(
                    () =>
                      new Promise((resolve) =>
                        requestAnimationFrame(() =>
                          requestAnimationFrame(() =>
                            resolve(performance.now() - window.__perf.start),
                          ),
                        ),
                      ),
                  ),
                )
                await page.waitForTimeout(90)
              }
              const gaps = await page.evaluate(() => {
                window.__perf.running = false
                return window.__perf.gaps
              })
              const sorted = [...samples].sort((a, b) => a - b)
              performanceReport = {
                samples: 50,
                p50: sorted[24],
                p95: sorted[47],
                max: sorted.at(-1),
                maxFrameGap: Math.max(...gaps),
                frameGapsOver100ms: gaps.filter((x) => x > 100).length,
              }
            }

            snapshots.push(
              await page.evaluate(() => ({
                reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
                text: document.querySelector('.experience-preview')?.innerText,
                svg: [...document.querySelectorAll('svg.openui-intelligent-svg')].map((svg) => {
                  const b = svg.getBBox()
                  return {
                    id: svg.closest('[data-experience-id]')?.dataset.experienceId,
                    label: svg.getAttribute('aria-label'),
                    rects: svg.querySelectorAll('rect').length,
                    texts: svg.querySelectorAll('text').length,
                    paths: svg.querySelectorAll('path').length,
                    box: { x: b.x, y: b.y, width: b.width, height: b.height },
                    viewBox: svg.getAttribute('viewBox'),
                    htmlChildren: [...svg.querySelectorAll('*')].some(
                      (n) => n.namespaceURI !== 'http://www.w3.org/2000/svg',
                    ),
                  }
                }),
              })),
            )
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
    for (const { width, theme } of profiles) {
      for (const fixture of referenceFixtures) {
        if (process.env.MATRIX_CASE && !process.env.MATRIX_CASE.split(',').includes(fixture.id)) {
          continue
        }
        snapshots = []
        performanceReport = null
        recoveryReport = null
        currentFixture = fixture
        const { id, artifact, actions } = fixture
        const row = {
          id,
          browser: browserName,
          width,
          theme,
          commit,
          fixtureHash,
          timezone: process.env.MATRIX_TIMEZONE || 'UTC',
          fixedDate: process.env.MATRIX_DATE || null,
          reducedMotion: 'reduce',
        }
        try {
          const result = await renderer.render({
            document: { artifact, reference: {}, resources: [], tasks: {}, sourceHash: id },
            input: {
              width,
              height: 844,
              theme,
              palette: 'forest',
              locale: 'zh-CN',
              scrollY: 0,
              actions,
            },
          })
          assert.equal(result.diagnostics.calculationStatus, 'ready')
          assert.equal(result.diagnostics.blockedRequests, 0)
          assert.ok(snapshots.every((s) => s.reducedMotion))
          const state = result.diagnostics.state
          for (const action of actions) {
            if (
              action.type === 'click' ||
              action.target === 'roomY' ||
              (process.env.MATRIX_PERFORMANCE && action.target === 'host')
            ) {
              continue
            }
            const f = artifact.stateSchema.fields.find((f) => f.id === action.target)
            if (f) {
              assert.deepEqual(
                state[f.id],
                f.type === 'number' ? Number(action.value) : action.value,
                action.target,
              )
            }
          }
          if (id === 'queue') {
            assert.equal(state.clock, 6)
          }
          if (id === 'room') {
            assert.equal(state.furnitureB.find((f) => f.id === 'sofa').y, 1.15)
            assert.equal(state.plan, 'B')
          }
          const expectedCheck =
            id === 'room'
              ? fixture.checks.find((c) => c.name === 'blocked-route-without-collision')
              : id === 'queue'
                ? fixture.checks.find((c) => c.name === 'two-counters-surge')
                : fixture.checks[0]
          const computed = (await executeCalculations(artifact, state)).values[
            'derived_' + expectedCheck.derived
          ]
          for (const [key, value] of Object.entries(expectedCheck.expected)) {
            assert.deepEqual(computed[key], value, key)
          }
          const canvasId = {
            launch: 'gantt',
            probability: 'matrix',
            queue: 'hall',
            room: 'layout',
          }[id]
          if (canvasId) {
            for (const [shotIndex, shot] of snapshots.entries()) {
              if (id === 'probability' && shotIndex === 0) {
                continue
              }
              const canvases = shot.svg.filter(
                (s) =>
                  s.id === canvasId ||
                  (id === 'probability' && s.label === '真实情况与检测结果的四格矩阵'),
              )
              assert.equal(canvases.length, 1, canvasId + ' canvas count')
              assert.equal(canvases[0].htmlChildren, false)
              assert.ok(canvases[0].rects > 0)
              assert.ok(canvases[0].box.width > 0 && canvases[0].box.height > 0)
              const [vx, vy, vw, vh] = canvases[0].viewBox.split(/\s+/).map(Number)
              const b = canvases[0].box
              assert.ok(
                b.x >= vx - 2 &&
                  b.y >= vy - 2 &&
                  b.x + b.width <= vx + vw + 2 &&
                  b.y + b.height <= vy + vh + 2,
                canvasId + ' geometry exceeds viewBox',
              )
            }
          }
          const cue = {
            household: '按预约完成上门检查',
            travel: 'Meadow Coast',
            procurement: '$3650',
            launch: '4月19日',
            probability: '3.48%',
            queue: '7.95',
            room: '60cm通路 · 未找到',
          }[id]
          assert.ok(snapshots.at(-1).text.includes(cue), 'visible result ' + cue)
          for (const frame of result.captures) {
            assert.equal(frame.horizontalOverflow, false)
            await writeFile(
              `${out}/${browserName}-${id}-${width}-${theme}-${frame.phase}.jpg`,
              Buffer.from(frame.data, 'base64'),
            )
          }
          Object.assign(row, {
            ok: true,
            build: result.build,
            state,
            svg: snapshots.map((s) => s.svg),
            applied: result.applied,
            performance: performanceReport,
            recovery: recoveryReport,
          })
        } catch (error) {
          Object.assign(row, {
            ok: false,
            error: {
              code: error.code,
              message: error.message,
              path: error.path,
              remedy: error.remedy,
            },
            svg: snapshots.map((s) => s.svg),
          })
          console.error(
            'FAIL',
            browserName,
            id,
            width,
            theme,
            error.code,
            error.message,
            error.remedy || '',
          )
        }
        row.browserVersion = browserVersion
        reports.push(row)
        console.log(`${browserName} ${id} ${width} ${theme}: ${row.ok ? 'PASS' : 'FAIL'}`)
        await writeFile(out + '/matrix.json', JSON.stringify(reports, null, 2))
      }
    }
  } finally {
    await renderer.close()
  }
}
assert.ok(
  reports.every((r) => r.ok),
  `${reports.filter((r) => !r.ok).length} matrix cases failed; see ${out}/matrix.json`,
)
