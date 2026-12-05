// Run after an isolated build (includes the required OpenUI patch): npm run build
import { patterns } from '../../src/experience/author-patterns.js'
import { experienceCaptureRenderer } from '../../src/experience/capture-renderer.js'
import { chromium, webkit } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const browserName = process.env.PATTERN_BROWSER || 'chromium'
assert(['chromium', 'webkit'].includes(browserName), 'PATTERN_BROWSER must be chromium or webkit')
const browserType = { chromium, webkit }[browserName]
const out = process.env.PATTERN_OUT || '/tmp/workpane-pattern-captures'
await mkdir(out, { recursive: true })
const actions = {
  'action-home': [
    { type: 'click', target: 'handoff:edit' },
    { type: 'fill', target: 'holderEdit', value: '阿青' },
    { type: 'check', target: 'keyEdit', value: true },
  ],
  'object-comparison': [
    { type: 'click', target: 'onlineDelivery:edit' },
    { type: 'check', target: 'onlineTiming', value: true },
  ],
  'parameter-calculator': [{ type: 'fill', target: 'depth', value: '160' }],
  'evidence-index': [{ type: 'click', target: 'original' }],
  'task-linked': [{ type: 'click', target: 'currentTask:complete' }],
}
const expected = {
  'action-home': '阿青到东门值班室',
  'object-comparison': '余60元',
  'parameter-calculator': '少10cm',
  'evidence-index': '12月19日14:00至16:00',
  'task-linked': '确认摄影展钥匙交接',
}
let snapshots = []
const renderer = experienceCaptureRenderer(process.env.PATTERN_DIST || 'dist', {
  launch: async () => {
    const browser = await browserType.launch()
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (options) => {
      const context = await newContext(options)
      const newPage = context.newPage.bind(context)
      context.newPage = async () => {
        const page = await newPage()
        const shot = page.screenshot.bind(page)
        page.screenshot = async (options) => {
          snapshots.push(
            await page.evaluate(() => ({
              text: document.querySelector('.experience-document').innerText,
              tasks: [...document.querySelectorAll('.experience-task-ref')].map((el) => ({
                id: el.getAttribute('data-experience-id'),
                title: el.querySelector('.experience-task-reading strong')?.textContent,
                status: el.querySelector('.experience-task-status')?.textContent,
                completeLabel: el.querySelector('[data-experience-id$=\":complete\"]')?.textContent,
                completeDisabled: el.querySelector('[data-experience-id$=\":complete\"]')?.disabled,
              })),
              comparisonBoxes: [...document.querySelectorAll('[data-experience-id]')]
                .filter((el) =>
                  [
                    'focus',
                    'next',
                    'comparison',
                    'local',
                    'online',
                    'quotes',
                    'delivery',
                    'onlineQuote',
                    'onlineDelivery',
                  ].includes(el.getAttribute('data-experience-id')),
                )
                .map((el) => ({
                  id: el.getAttribute('data-experience-id'),
                  x: el.getBoundingClientRect().x,
                  y: el.getBoundingClientRect().y,
                  width: el.getBoundingClientRect().width,
                  height: el.getBoundingClientRect().height,
                })),
              focused: document.activeElement
                ?.closest('[data-experience-id]')
                ?.getAttribute('data-experience-id'),
              visibleFields: [...document.querySelectorAll('input,[role=checkbox]')]
                .filter((el) => el.getClientRects().length)
                .map((el) => ({
                  id: el.closest('[data-experience-id]')?.getAttribute('data-experience-id'),
                  value: el.value,
                  checked: el.checked ?? el.getAttribute('aria-checked') === 'true',
                })),
              editorContexts: [...document.querySelectorAll('.experience-editor-context')]
                .filter((el) => el.getClientRects().length)
                .map((el) => el.textContent),
              openEditors: [
                ...document.querySelectorAll('.experience-editor-body:not([hidden])'),
              ].map((el) => el.getAttribute('aria-label')),
              svg: [...document.querySelectorAll('svg.openui-intelligent-svg')].map((el) => ({
                rects: el.querySelectorAll('rect').length,
                namespace: [...el.querySelectorAll('*')].every(
                  (n) => n.namespaceURI === 'http://www.w3.org/2000/svg',
                ),
              })),
            })),
          )
          return shot(options)
        }
        return page
      }
      return context
    }
    return browser
  },
})
const results = []
try {
  for (const width of [320, 390, 1200]) {
    for (const theme of ['light', 'dark']) {
      for (const [id, p] of Object.entries(patterns)) {
        const previewTasks = structuredClone(p.previewTasks ?? {})
        snapshots = []
        const result = await renderer.render({
          document: {
            artifact: p.artifact,
            reference: {},
            resources: [],
            tasks: previewTasks,
            sourceHash: id,
          },
          input: {
            width,
            height: 844,
            theme,
            palette: 'forest',
            locale: 'zh-CN',
            scrollY: 0,
            actions: actions[id],
          },
        })
        assert.equal(result.diagnostics.blockedRequests, 0)
        assert(snapshots.at(-1).text.includes(expected[id]), id + ' result text')
        if (id === 'object-comparison') {
          const boxes = snapshots[0].comparisonBoxes
          const box = (id) => boxes.find((b) => b.id === id)
          assert.equal(box('local').y, box('online').y)
          assert(box('online').x > box('local').x)
          assert(
            box('next').y + box('next').height < box('comparison').y,
            'current decision and next action precede the comparison',
          )
          assert(
            box('delivery').y + box('delivery').height < 700,
            'both options and consequences fit in the first viewport',
          )
          assert.equal(
            snapshots[0].visibleFields.length,
            1,
            'only shared budget is initially editable',
          )
        }
        if (id === 'task-linked') {
          assert.deepEqual(result.diagnostics.blockedEffects, [
            { type: 'would-dispatch', actionId: 'finishHandoff' },
          ])
          assert.deepEqual(previewTasks, p.previewTasks)
          assert.deepEqual(result.diagnostics.state, {
            contact: '小林',
            confirmed: false,
            evidence: '',
          })
          for (const shot of snapshots) {
            assert.deepEqual(shot.tasks, [
              {
                id: 'currentTask',
                title: '确认摄影展钥匙交接',
                status: '待处理',
                completeLabel: '标记完成',
                completeDisabled: false,
              },
            ])
          }
        }
        if (id === 'parameter-calculator') {
          assert.equal(snapshots[0].svg.length, 1)
          assert.equal(snapshots[0].svg[0].rects, 3)
          assert(snapshots.every((s) => s.svg.every((v) => v.namespace)))
        }
        for (const frame of result.captures) {
          assert.equal(frame.horizontalOverflow, false)
          await writeFile(
            `${out}/${id}-${width}-${theme}-${frame.phase}.jpg`,
            Buffer.from(frame.data, 'base64'),
          )
        }
        results.push({
          id,
          browser: browserName,
          width,
          theme,
          ok: true,
          blockedEffects: result.diagnostics.blockedEffects,
          runtime: result.runtime,
          catalog: result.catalog,
          artifactHash: createHash('sha256').update(JSON.stringify(p.artifact)).digest('hex'),
          state: result.diagnostics.state,
          build: result.build,
          visible: snapshots.map((s) => s.text),
          interaction: snapshots.map(({ text, svg, ...s }) => s),
        })
        await writeFile(out + '/results.json', JSON.stringify(results, null, 2))
        console.log(id, width, theme, 'PASS')
      }
    }
  }
  for (const scenario of [
    {
      id: 'object-comparison',
      name: 'delivery-entry-first',
      actions: [{ type: 'click', target: 'onlineDelivery:edit' }],
      check: (s) => {
        assert.equal(s.focused, 'onlineTiming')
        assert(s.visibleFields.some((f) => f.id === 'onlineTiming'))
        assert(!s.visibleFields.some((f) => f.id === 'onlinePrice'))
        assert.equal(s.openEditors.length, 1)
        assert.match(s.openEditors[0], /云印店/)
        assert(s.editorContexts.some((t) => t.includes('云印店')))
        const editor = s.comparisonBoxes.find(
          (b) => b.id === (s.focused === 'onlineTiming' ? 'onlineDelivery' : 'onlineQuote'),
        )
        assert(editor.width > 300, 'open comparison editor uses full available width')
      },
    },
    {
      id: 'object-comparison',
      name: 'quote-entry-first',
      actions: [{ type: 'click', target: 'onlineQuote:edit' }],
      check: (s) => {
        assert.equal(s.focused, 'onlinePrice')
        assert(s.visibleFields.some((f) => f.id === 'onlinePrice' && f.value === '140'))
        assert(!s.visibleFields.some((f) => f.id === 'onlineTiming'))
        assert.equal(s.openEditors.length, 1)
        assert.match(s.openEditors[0], /云印店/)
        assert(s.editorContexts.some((t) => t.includes('云印店')))
        const editor = s.comparisonBoxes.find(
          (b) => b.id === (s.focused === 'onlineTiming' ? 'onlineDelivery' : 'onlineQuote'),
        )
        assert(editor.width > 300, 'open comparison editor uses full available width')
      },
    },
    {
      id: 'object-comparison',
      name: 'quote-zero-reopen',
      actions: [
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '' },
        { type: 'fill', target: 'onlinePrice', value: '0' },
        { type: 'click', target: 'onlineQuote:close' },
        { type: 'click', target: 'onlineQuote:edit' },
      ],
      check: (s) => {
        assert.equal(s.focused, 'onlinePrice')
        assert(s.visibleFields.some((f) => f.id === 'onlinePrice' && f.value === '0'))
        assert(!s.visibleFields.some((f) => f.id === 'onlineTiming'))
        assert.match(s.text, /先索取到货承诺。/)
      },
    },
    {
      id: 'action-home',
      name: 'handoff-entry-first',
      actions: [{ type: 'click', target: 'handoff:edit' }],
      check: (s) => {
        assert.equal(s.focused, 'keyEdit')
        assert(s.visibleFields.some((f) => f.id === 'holderEdit'))
        assert(!s.visibleFields.some((f) => f.id === 'installedEdit'))
        assert.match(s.openEditors[0], /周五入场/)
        assert(s.editorContexts.some((t) => t.includes('周五入场')))
      },
    },
    {
      id: 'object-comparison',
      name: 'unknown-budget',
      actions: [{ type: 'fill', target: 'budget', value: '' }],
      check: (s) => {
        assert.match(s.text, /先补预算/)
        assert.equal((s.text.match(/未知/g) || []).length, 1)
        assert.match(s.text, /¥180/)
        assert.match(s.text, /¥140/)
        assert.doesNotMatch(s.text, /-180|-140|预算余量|预算待补/)
      },
    },
    {
      id: 'object-comparison',
      name: 'zero-budget',
      actions: [{ type: 'fill', target: 'budget', value: '0' }],
      check: (s) => {
        assert.match(s.text, /超180元/)
        assert.match(s.text, /超140元/)
      },
    },
    {
      id: 'object-comparison',
      name: 'precise-amount',
      actions: [
        { type: 'fill', target: 'budget', value: '200.25' },
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '139.9' },
        { type: 'click', target: 'onlineDelivery:edit' },
        { type: 'check', target: 'onlineTiming', value: true },
      ],
      check: (s) => assert.match(s.text, /余60.35元/),
    },
    {
      id: 'object-comparison',
      name: 'unknown-quote',
      actions: [
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '' },
      ],
      check: (s) => {
        assert.match(s.text, /选街角店，周五自取/)
        assert.match(s.text, /报价待核对/)
        assert.match(s.text, /先补全包报价。/)
      },
    },
    {
      id: 'object-comparison',
      name: 'zero-after-unknown',
      actions: [
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '' },
        { type: 'fill', target: 'onlinePrice', value: '0' },
      ],
      check: (s) => {
        assert.match(s.text, /¥0/)
        assert.match(s.text, /待核/)
        assert.match(s.text, /先索取到货承诺。/)
        assert.match(s.text, /选街角店，周五自取/)
        assert.doesNotMatch(s.text, /报价待核对|补全包报价/)
      },
    },
    {
      id: 'object-comparison',
      name: 'confirmed-zero-quote',
      actions: [
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '0' },
        { type: 'click', target: 'onlineDelivery:edit' },
        { type: 'check', target: 'onlineTiming', value: true },
      ],
      check: (s) => {
        assert.match(s.text, /云印店已满足条件，更省预算/)
        assert.match(s.text, /余200元/)
        assert.match(s.text, /可按已核实报价安排云印下单/)
        assert.doesNotMatch(s.text, /待核|报价待核对|只差到货/)
      },
    },
    {
      id: 'object-comparison',
      name: 'withdraw-delivery',
      actions: [
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '0' },
        { type: 'click', target: 'onlineDelivery:edit' },
        { type: 'check', target: 'onlineTiming', value: true },
        { type: 'check', target: 'onlineTiming', value: false },
      ],
      check: (s) => {
        assert.match(s.text, /选街角店，周五自取/)
        assert.match(s.text, /可安排街角店取件/)
        assert.match(s.text, /待核/)
        assert.match(s.text, /先索取到货承诺。/)
        assert.doesNotMatch(s.text, /云印店已满足条件|可按已核实报价安排云印下单/)
      },
    },
    {
      id: 'object-comparison',
      name: 'withdraw-quote',
      actions: [
        { type: 'click', target: 'onlineDelivery:edit' },
        { type: 'check', target: 'onlineTiming', value: true },
        { type: 'click', target: 'onlineQuote:edit' },
        { type: 'fill', target: 'onlinePrice', value: '' },
      ],
      check: (s) => {
        assert.match(s.text, /选街角店，周五自取/)
        assert.match(s.text, /先补全包报价。/)
        assert.doesNotMatch(s.text, /云印店已满足条件|可按已核实报价安排云印下单/)
      },
    },
    {
      id: 'object-comparison',
      name: 'unknown-budget-confirmed',
      actions: [
        { type: 'click', target: 'onlineDelivery:edit' },
        { type: 'check', target: 'onlineTiming', value: true },
        { type: 'fill', target: 'budget', value: '' },
      ],
      check: (s) => {
        assert.match(s.text, /先补预算，再决定/)
        assert.doesNotMatch(
          s.text,
          /先补预算；报价与交期按实际记录保留。|预算余量|预算待补|可按已核实报价安排云印下单|只差到货/,
        )
      },
    },
    {
      id: 'action-home',
      name: 'completed-without-handoff',
      actions: [
        { type: 'click', target: 'installation:edit' },
        { type: 'check', target: 'installedEdit', value: true },
        { type: 'click', target: 'installation:close' },
        { type: 'click', target: 'installation:edit' },
      ],
      check: (s) => {
        assert.equal(s.focused, 'installedEdit')
        assert(s.visibleFields.some((f) => f.id === 'installedEdit' && f.checked))
        assert(!s.visibleFields.some((f) => f.id === 'keyEdit'))
        assert.match(s.text, /先核对入场记录/)
        assert.match(s.text, /不自动补齐/)
        assert.match(s.text, /完成记录与交接证据不一致；先核实记录。/)
        assert.match(s.openEditors[0], /社区摄影展/)
        assert(s.editorContexts.some((t) => t.includes('社区摄影展')))
      },
    },
    {
      id: 'action-home',
      name: 'withdraw-key',
      actions: [
        { type: 'click', target: 'handoff:edit' },
        { type: 'fill', target: 'holderEdit', value: '阿青' },
        { type: 'check', target: 'keyEdit', value: true },
        { type: 'check', target: 'keyEdit', value: false },
      ],
      check: (s) => {
        assert.match(s.text, /请阿青确认钥匙交接/)
        assert.match(s.text, /阿青 · 待确认/)
        assert.match(s.text, /请阿青与值班员确认周五17:30交接。/)
        assert.doesNotMatch(s.text, /可按时入场|带展品入场|阿青到东门值班室取钥匙，再开始布展/)
      },
    },
    {
      id: 'parameter-calculator',
      name: 'unknown-size',
      actions: [{ type: 'fill', target: 'depth', value: '' }],
      check: (s) => {
        assert.match(s.text, /先补尺寸/)
        assert.equal(s.svg.length, 0)
      },
    },
    {
      id: 'parameter-calculator',
      name: 'precise-size',
      actions: [{ type: 'fill', target: 'depth', value: '149.5' }],
      check: (s) => {
        assert.match(s.text, /90.5 cm/)
        assert.equal(s.svg.length, 1)
      },
    },
  ]) {
    snapshots = []
    const p = patterns[scenario.id]
    const result = await renderer.render({
      document: {
        artifact: p.artifact,
        reference: {},
        resources: [],
        tasks: {},
        sourceHash: scenario.id,
      },
      input: {
        width: 390,
        height: 844,
        theme: 'light',
        palette: 'forest',
        locale: 'zh-CN',
        scrollY: 0,
        actions: scenario.actions,
      },
    })
    scenario.check(snapshots.at(-1))
    assert.equal(result.diagnostics.blockedRequests, 0)
    for (const frame of result.captures) {
      assert.equal(frame.horizontalOverflow, false)
      await writeFile(
        `${out}/${scenario.id}-${scenario.name}-${frame.phase}.jpg`,
        Buffer.from(frame.data, 'base64'),
      )
    }
    results.push({
      id: scenario.id,
      browser: browserName,
      scenario: scenario.name,
      ok: true,
      runtime: result.runtime,
      catalog: result.catalog,
      artifactHash: createHash('sha256').update(JSON.stringify(p.artifact)).digest('hex'),
      state: result.diagnostics.state,
      build: result.build,
      visible: snapshots.map((s) => s.text),
      interaction: snapshots.map(({ text, svg, ...s }) => s),
    })
    await writeFile(out + '/results.json', JSON.stringify(results, null, 2))
    console.log(scenario.name, 'PASS')
  }
} finally {
  await renderer.close()
}
