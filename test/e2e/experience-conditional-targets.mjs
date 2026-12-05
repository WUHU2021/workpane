import { createRequire } from 'node:module'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const repo = fileURLToPath(new URL('../../', import.meta.url))
const out = process.env.CONDITIONAL_TARGETS_OUT || '/tmp/workpane-conditional-targets'
mkdirSync(out, { recursive: true })
const require = createRequire(repo + '/package.json')
const { chromium, webkit } = require('playwright')
const { experienceCaptureRenderer } = await import(repo + '/src/experience/capture-renderer.js')
const { FORMAT, RUNTIME, CATALOG } = await import(repo + '/src/experience/catalog.js')
const report = []
const base = `root = Col([filter, trips])
$mode = "a"
$amountA = 10
$amountB = 20
filter = Input($mode, "候选筛选")
TRIPS
panelA = Disclosure("候选A资料", "A来源", [editA])
panelB = Disclosure("候选B资料", "B来源", [editB])
editA = InlineEdit("费用", $amountA, [fieldA, fieldMirrorA], "USD", "候选A")
editB = InlineEdit("费用", $amountB, [fieldB], "USD", "候选B")
fieldA = MoneyField($amountA, "候选A费用", "USD")
fieldB = MoneyField($amountB, "候选B费用", "USD")
fieldMirrorA = MoneyField($amountA, "候选A复核费用", "USD")`
for (const browser of (process.env.CONDITIONAL_TARGETS_BROWSERS || 'chromium,webkit').split(',')) {
  for (const variant of ['conditional', 'direct']) {
    const row = { browser, variant, steps: [] }
    const program = base.replace(
      'TRIPS',
      variant === 'conditional'
        ? 'trips = Col([$mode == "a" ? panelA : panelB])'
        : 'trips = Col([panelA, panelB])',
    )
    const artifact = {
      format: FORMAT,
      runtime: RUNTIME,
      catalog: CATALOG,
      program,
      stateSchema: {
        version: 1,
        fields: [
          {
            id: 'mode',
            type: 'string',
            nullable: false,
            scope: 'view',
            initial: 'a',
            meaning: 'candidate selector',
          },
          ...['A', 'B'].map((x) => ({
            id: 'amount' + x,
            type: 'number',
            nullable: true,
            scope: 'workspace',
            initial: x === 'A' ? 10 : 20,
            meaning: 'candidate amount',
          })),
        ],
      },
      sources: [],
      actions: [],
      assets: [],
    }
    writeFileSync(out + '/' + variant + '-artifact.json', JSON.stringify(artifact, null, 2))
    const renderer = experienceCaptureRenderer(
      process.env.EXPERIENCE_CAPTURE_DIST || repo + '/dist',
      {
        launch: async () => {
          const b = await (browser === 'webkit'
            ? webkit.launch({
                executablePath:
                  process.env.WEBKIT_EXECUTABLE ||
                  '/tmp/workpane-webkit-browser/webkit-2388/pw_run.sh',
              })
            : chromium.launch())
          const nc = b.newContext.bind(b)
          b.newContext = async (options) => {
            const c = await nc(options)
            const np = c.newPage.bind(c)
            c.newPage = async () => {
              const p = await np()
              const shot = p.screenshot.bind(p)
              p.screenshot = async (options) => {
                const snap = async (label) =>
                  row.steps.push({
                    label,
                    ...(await p.evaluate(() => ({
                      state: window.__workpaneExperiencePreview?.state,
                      targets: [...document.querySelectorAll('[data-experience-id]')].map((e) =>
                        e.getAttribute('data-experience-id'),
                      ),
                      anchors: [...document.querySelectorAll('[data-experience-anchor]')].map((e) =>
                        e.getAttribute('data-experience-anchor'),
                      ),
                      text: document.querySelector('.experience-document')?.innerText,
                    }))),
                  })
                const settle = () =>
                  p.evaluate(
                    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
                  )
                const open = async (name) => {
                  const summary = p.locator('summary').filter({ hasText: `候选${name}资料` })
                  if (await summary.count()) {
                    if (!(await summary.evaluate((el) => el.parentElement.open))) {
                      await summary.click()
                    }
                  } else {
                    await p.getByText(`候选${name}资料`, { exact: true }).click()
                  }
                  const t = p.getByRole('button', { name: `编辑：候选${name} · 费用`, exact: true })
                  if (await t.count()) {
                    await t.click()
                  }
                  await settle()
                  assert(
                    await p
                      .getByRole('group', { name: `编辑：候选${name} · 费用`, exact: true })
                      .getByText(`候选${name} · 费用`, { exact: true })
                      .isVisible(),
                  )
                  return p.getByRole('textbox', { name: new RegExp(`候选${name}费用`) })
                }
                try {
                  await snap('initial')
                  const a = await open('A')
                  await snap('A opened')
                  for (const value of ['0', '', '123.45']) {
                    await a.fill(value)
                    await a.blur()
                    await settle()
                    await snap('A input ' + JSON.stringify(value))
                    assert.equal(
                      await p.getByRole('textbox', { name: /候选A复核费用/ }).inputValue(),
                      value,
                    )
                  }
                  await shot({ path: out + `/${browser}-${variant}-A.png` })
                  const filter = p.getByRole('textbox', { name: '候选筛选', exact: true })
                  await filter.fill('b')
                  await filter.blur()
                  await settle()
                  const bb = await open('B')
                  await bb.fill('77')
                  await bb.blur()
                  await settle()
                  await snap('B input 77')
                  await filter.fill('a')
                  await filter.blur()
                  await settle()
                  const aa = await open('A')
                  await snap('return A')
                  row.returnInput = await aa.inputValue()
                  await shot({ path: out + `/${browser}-${variant}-return.png` })
                } catch (e) {
                  row.interactionError = e.message
                }
                return shot(options)
              }
              return p
            }
            return c
          }
          return b
        },
      },
    )
    try {
      const r = await renderer.render({
        document: { artifact, reference: {}, resources: [], tasks: {}, sourceHash: variant },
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
      row.build = r.build
      row.diagnostics = r.diagnostics
    } catch (e) {
      row.captureError = { code: e.code, message: e.message, remedy: e.remedy }
    } finally {
      await renderer.close()
    }
    try {
      assert(!row.interactionError, row.interactionError)
      assert(!row.captureError, JSON.stringify(row.captureError))
      assert.equal(row.returnInput, '123.45')
      const expected = [
        { mode: 'a', amountA: 10, amountB: 20 },
        { mode: 'a', amountA: 10, amountB: 20 },
        { mode: 'a', amountA: 0, amountB: 20 },
        { mode: 'a', amountA: null, amountB: 20 },
        { mode: 'a', amountA: 123.45, amountB: 20 },
        { mode: 'b', amountA: 123.45, amountB: 77 },
        { mode: 'a', amountA: 123.45, amountB: 77 },
      ]
      assert.deepEqual(
        row.steps.map((s) => s.state),
        expected,
      )
      for (const step of row.steps) {
        const name = step.state.mode === 'b' ? 'B' : 'A'
        for (const id of ['panel' + name, 'edit' + name, 'field' + name]) {
          assert(step.targets.includes(id), step.label + ' missing target ' + id)
          assert(step.anchors.includes(id), step.label + ' missing annotation anchor ' + id)
        }
        assert(step.targets.includes('edit' + name + ':edit'))
        assert(!step.targets.some((id) => id.startsWith('undefined:')))
        if (name === 'A') {
          assert(step.targets.includes('fieldMirrorA'))
          assert(step.anchors.includes('fieldMirrorA'))
        }
      }
      row.passed = true
    } catch (e) {
      row.passed = false
      row.assertionError = e.message
    }
    report.push(row)
    writeFileSync(out + '/report.json', JSON.stringify(report, null, 2))
    console.log(
      browser,
      variant,
      JSON.stringify({
        error: row.interactionError || row.captureError,
        returnInput: row.returnInput,
        states: row.steps.map((s) => [s.label, s.state]),
        anchors: row.steps[1]?.anchors,
        targets: row.steps[1]?.targets,
      }),
    )
  }
}

assert(
  report.every((r) => r.passed),
  JSON.stringify(
    report
      .filter((r) => !r.passed)
      .map((r) => ({ browser: r.browser, variant: r.variant, error: r.assertionError })),
  ),
)
console.log(
  'Conditional/direct targets, annotation anchors, repeated bindings, nullable edits and switch-back persistence: ' +
    report.length +
    ' scenarios passed',
)

await import('./experience-anonymous-targets.mjs')
