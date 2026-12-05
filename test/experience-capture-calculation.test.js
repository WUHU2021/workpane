import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { experienceCaptureRenderer } from '../src/experience/capture-renderer.js'
import { FORMAT, RUNTIME, CATALOG } from '../src/experience/catalog.js'

const artifact = () => ({
  format: FORMAT,
  runtime: RUNTIME,
  catalog: CATALOG,
  program:
    'root = Col([amount, result, comparison])\namount = MoneyField($amount,"Required amount","USD")\nresult = Text("Result " + $derived_value)\ncomparison = Table(["Result"],[[$derived_value]])\n$amount = 100',
  stateSchema: {
    version: 1,
    fields: [
      {
        id: 'amount',
        type: 'number',
        nullable: false,
        scope: 'workspace',
        initial: 100,
        meaning: 'Required operand',
      },
    ],
  },
  calculations: [
    {
      id: 'value',
      inputs: ['amount'],
      source: '({amount})=>amount-12',
      output: { type: 'number', nullable: false },
    },
  ],
  sources: [],
  assets: [],
  actions: [],
  designBrief: {
    readerGoal: 'Inspect input validity',
    consequence: 'Invalid result',
    firstScreen: 'Input and result',
  },
})
const input = (actions) => ({
  width: 390,
  height: 844,
  theme: 'light',
  palette: 'plum',
  locale: 'zh-CN',
  scrollY: 0,
  actions,
})
const clear = { type: 'fill', target: 'amount', value: '' }
const zero = { type: 'fill', target: 'amount', value: '0' }

test('spacing warnings inspect a Grid only when it renders as one column', async (t) => {
  const renderer = experienceCaptureRenderer(process.env.EXPERIENCE_CAPTURE_DIST || 'dist')
  t.after(() => renderer.close())
  const fixture = artifact()
  fixture.program = fixture.program.replace(
    'root = Col([amount, result, comparison])',
    'root = Col([settings])\nsettings = Grid([amount, result],2,160,8)',
  )
  const capture = async (width) => {
    const document = {
      artifact: fixture,
      reference: {},
      sourceHash: 'responsive-grid',
      resources: [],
      tasks: {},
    }
    const result = await renderer.render({ document, input: { ...input([]), width } })
    return result.captures[0].spacingWarnings
  }
  assert.deepEqual(await capture(320), [
    { layout: 'settings', before: 'amount', after: 'result', gap: 32, limit: 12 },
  ])
  assert.deepEqual(await capture(430), [])
})

test('Transformer replay reports oversized authored gaps and renders the compact revision', async (t) => {
  const renderer = experienceCaptureRenderer(process.env.EXPERIENCE_CAPTURE_DIST || 'dist')
  t.after(() => renderer.close())
  const capture = async (name) => {
    const artifact = JSON.parse(
      readFileSync(new URL(`./fixtures/experience-transformer/${name}.json`, import.meta.url)),
    )
    const result = await renderer.render({
      document: { artifact, reference: {}, sourceHash: name, resources: [], tasks: {} },
      input: { ...input([]), sectionId: 'config' },
    })
    return result.captures[0]
  }
  const before = await capture('before')
  assert(
    before.spacingWarnings.some(
      ({ layout, gap, limit }) => layout === 'root' && gap === 48 && limit === 24,
    ),
  )
  const after = await capture('after')
  assert.deepEqual(after.spacingWarnings, [])
  assert.equal(after.horizontalOverflow, false)
  assert(after.contentHeight < before.contentHeight)
  if (process.env.EXPERIENCE_CAPTURE_EVIDENCE) {
    const directory = process.env.EXPERIENCE_CAPTURE_EVIDENCE
    mkdirSync(directory, { recursive: true })
    for (const [name, frame] of [
      ['transformer-before', before],
      ['transformer-after', after],
    ]) {
      writeFileSync(`${directory}/${name}.jpg`, Buffer.from(frame.data, 'base64'))
    }
  }
})

test('real capture accepts action-induced input blocking, retains diagnostics, and allows repair without accepting model/VM errors', async (t) => {
  const shots = []
  const renderer = experienceCaptureRenderer(process.env.EXPERIENCE_CAPTURE_DIST || 'dist', {
    launch: async () => {
      const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND'] })
      const newContext = browser.newContext.bind(browser)
      browser.newContext = async (options) => {
        const context = await newContext(options)
        const newPage = context.newPage.bind(context)
        context.newPage = async () => {
          const page = await newPage()
          const screenshot = page.screenshot.bind(page)
          page.screenshot = async (screenshotOptions) => {
            shots.push({
              text: await page.locator('.experience-preview').innerText(),
              raw: await page.locator('[data-experience-id="amount"] input').inputValue(),
            })
            return screenshot(screenshotOptions)
          }
          return page
        }
        return context
      }
      return browser
    },
  })
  t.after(() => renderer.close())
  const render = (a, actions = []) =>
    renderer
      .render({
        document: {
          artifact: a,
          reference: {},
          sourceHash: 'synthetic-input-contract',
          resources: [],
          tasks: {},
        },
        input: input(actions),
      })
      .catch((error) => {
        if (error.status !== 422) {
          console.error(error)
        }
        throw error
      })
  const blocked = await render(artifact(), [clear])
  assert.equal(blocked.diagnostics.calculationStatus, 'blocked')
  assert.equal(blocked.diagnostics.calculationError.code, 'CALCULATION_INPUT')
  assert.equal(blocked.diagnostics.calculationSteps[0].status, 'blocked')
  assert.deepEqual(blocked.applied, [clear])
  assert.equal(blocked.diagnostics.state.amount, 100)
  assert.equal(blocked.captures.length, 2)
  assert.equal(blocked.captures[1].mimeType, 'image/jpeg')
  assert.ok(Buffer.from(blocked.captures[1].data, 'base64').length > 1000)
  assert.equal(shots.at(-1).raw, '')
  assert(!shots.at(-1).text.includes('88'))
  assert.match(shots.at(-1).text, /计算暂不可用/)
  const restored = await render(artifact(), [clear, zero])
  assert.equal(restored.diagnostics.calculationStatus, 'ready')
  assert.equal(restored.diagnostics.calculationError, null)
  assert.deepEqual(
    restored.diagnostics.calculationSteps.map((x) => x.status),
    ['blocked', 'ready'],
  )
  assert.equal(restored.diagnostics.calculationSteps[0].error.code, 'CALCULATION_INPUT')
  assert.deepEqual(restored.applied, [clear, zero])
  assert.equal(restored.diagnostics.state.amount, 0)
  assert.equal(shots.at(-1).raw, '0')
  assert.match(shots.at(-1).text, /Result -12/)
  if (process.env.EXPERIENCE_CAPTURE_EVIDENCE) {
    mkdirSync(process.env.EXPERIENCE_CAPTURE_EVIDENCE, { recursive: true })
    for (const [name, result] of [
      ['blocked', blocked],
      ['restored', restored],
    ]) {
      writeFileSync(
        `${process.env.EXPERIENCE_CAPTURE_EVIDENCE}/${name}.jpg`,
        Buffer.from(result.captures.at(-1).data, 'base64'),
      )
      writeFileSync(
        `${process.env.EXPERIENCE_CAPTURE_EVIDENCE}/${name}.json`,
        JSON.stringify({ applied: result.applied, diagnostics: result.diagnostics }, null, 2),
      )
    }
  }
  const invalid = artifact()
  invalid.stateSchema.fields[0].initial = null
  invalid.program = invalid.program.replace('$amount = 100', '$amount = null')
  await assert.rejects(render(invalid), { status: 422, code: 'CALCULATION_INPUT' })
  for (const source of [
    '({amount})=>{if(amount===0)throw Error("failure");return amount-12}',
    '({amount})=>{if(amount===0)while(true){};return amount-12}',
  ]) {
    const bad = artifact()
    bad.calculations[0].source = source
    await assert.rejects(
      render(bad, [zero]),
      (e) =>
        e.status === 422 &&
        ['CALCULATION_EXECUTION', 'CALCULATION_BUDGET', 'CALCULATION_TIMEOUT'].includes(e.code),
    )
  }
  const initialThrow = artifact()
  initialThrow.calculations[0].source = '()=>{throw Error("initial failure")}'
  await assert.rejects(render(initialThrow), { status: 422, code: 'CALCULATION_EXECUTION' })
})
