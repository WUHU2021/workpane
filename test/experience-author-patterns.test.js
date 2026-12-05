import test from 'node:test'
import assert from 'node:assert/strict'
import { patterns, patternIndex } from '../src/experience/author-patterns.js'
import { experienceAuthor } from '../src/experience/author.js'
import { createIsolatedValidator } from '../src/experience/engine-worker.js'
import { executeCalculations } from '../src/experience/calculation-core.js'
test('discoverable patterns remain runnable against the current async engine', async () => {
  const worker = createIsolatedValidator()
  try {
    assert.deepEqual(Object.keys(patterns), [
      'action-home',
      'object-comparison',
      'parameter-calculator',
      'evidence-index',
      'task-linked',
    ])
    for (const [id, p] of Object.entries(patterns)) {
      const result = await worker.validate(p.artifact)
      assert.deepEqual(result.diagnostics, [], id)
      assert(p.use && p.avoid)
      assert.deepEqual(patternIndex.find((example) => example.id === id).previewRequest, {
        target: { kind: 'example', example: id },
        width: 390,
        theme: 'light',
      })
    }
  } finally {
    worker.close()
  }
})
const calculate = async (id, patch = {}) => {
  const artifact = patterns[id].artifact,
    state = {
      ...Object.fromEntries(artifact.stateSchema.fields.map((f) => [f.id, f.initial])),
      ...patch,
    }
  return Object.values((await executeCalculations(artifact, state)).values)[0]
}
test('known complete quote stays feasible while cheaper evidence is missing', async () => {
  const initial = await calculate('object-comparison')
  assert.match(initial.headline, /街角店/)
  assert.match(initial.localStatus, /满足/)
  assert.match(initial.onlineStatus, /交期待核实/)
  const confirmed = await calculate('object-comparison', { onlineOnTime: true })
  assert.match(confirmed.headline, /云印店/)
  assert.equal(confirmed.onlineMargin, '余60元')
  assert.match(confirmed.next, /可按已核实报价安排云印下单/)
  assert.doesNotMatch(confirmed.next, /核对书面承诺/)
  const unknown = await calculate('object-comparison', { onlineTotal: null, onlineOnTime: true })
  assert.match(unknown.headline, /街角店/)
  assert.match(unknown.onlineStatus, /待核对/)
  const decimal = await calculate('object-comparison', { onlineTotal: 139.9, onlineOnTime: true })
  assert.equal(decimal.onlineMargin, '余60.1元')
  assert.doesNotMatch(decimal.next, /000000/)
  const free = await calculate('object-comparison', { onlineTotal: 0, onlineOnTime: true })
  assert.equal(free.totalLabel, '¥0')
  assert.equal(free.onlineMargin, '余200元')
  const tight = await calculate('object-comparison', { budget: 160 })
  assert.match(tight.localStatus, /超出/)
  assert.match(tight.status, /暂无/)
  const equal = await calculate('object-comparison', { onlineTotal: 180, onlineOnTime: true })
  assert.match(equal.headline, /街角店/)
  const invalid = await calculate('object-comparison', { onlineTotal: -1, onlineOnTime: true })
  assert.match(invalid.headline, /街角店/)
  assert.match(invalid.onlineStatus, /待核对/)
})
test('quote null, genuine zero, confirmation and withdrawal update current copy beside the editor', async () => {
  const unknown = await calculate('object-comparison', { onlineTotal: null })
  assert.equal(unknown.totalLabel, '报价待核对')
  assert.equal(unknown.onlineBalance, null)
  assert.equal(unknown.onlineStatus, '报价待核对')
  assert.equal(unknown.onlineNext, '补全包报价与到货承诺。')
  assert.equal(unknown.headline, '选街角店，周五自取')
  const zero = await calculate('object-comparison', { onlineTotal: 0 })
  assert.equal(zero.totalLabel, '¥0')
  assert.equal(zero.onlineBalance, 200)
  assert.equal(zero.onlineStatus, '交期待核实')
  assert.equal(zero.onlineNext, '报价已明确，只差到货承诺。')
  assert.equal(zero.headline, '选街角店，周五自取')
  const confirmed = await calculate('object-comparison', { onlineTotal: 0, onlineOnTime: true })
  assert.equal(confirmed.onlineStatus, '满足预算与时间')
  assert.equal(confirmed.headline, '云印店已满足条件，更省预算')
  assert.equal(confirmed.onlineNext, '信息已齐，可按已核实条件安排下单。')
  assert.equal(confirmed.next, '可按已核实报价安排云印下单；本页不会代下单。')
  const withdrawn = await calculate('object-comparison', { onlineTotal: 0, onlineOnTime: false })
  assert.equal(withdrawn.onlineStatus, '交期待核实')
  assert.equal(withdrawn.onlineNext, '报价已明确，只差到货承诺。')
  assert.equal(withdrawn.headline, '选街角店，周五自取')
  assert.equal(withdrawn.next, '可安排街角店取件；若考虑云印，先索取到货承诺。')
  const priceWithdrawn = await calculate('object-comparison', {
    onlineTotal: null,
    onlineOnTime: true,
  })
  assert.equal(priceWithdrawn.onlineNext, '补全包报价；到货已承诺。')
  assert.equal(priceWithdrawn.headline, '选街角店，周五自取')
  assert.match(patterns['object-comparison'].artifact.program, /原始书面报价.*12月8日存档/)
})
test('nullable budget propagates to every margin and recommendation while genuine zero remains zero', async () => {
  const unknown = await calculate('object-comparison', { budget: null, onlineOnTime: true })
  assert.equal(unknown.localBalance, null)
  assert.equal(unknown.onlineBalance, null)
  assert.equal(unknown.localMargin, '')
  assert.equal(unknown.onlineMargin, '')
  assert.match(unknown.headline, /先补预算/)
  assert.match(unknown.localStatus, /预算待补/)
  assert.match(unknown.onlineStatus, /预算待补/)
  assert.equal(unknown.onlineNext, '先补预算；报价与交期按实际记录保留。')
  assert.doesNotMatch(unknown.next, /余-?\d/)
  const zero = await calculate('object-comparison', { budget: 0, onlineOnTime: true })
  assert.equal(zero.localBalance, -180)
  assert.equal(zero.onlineBalance, -140)
  assert.equal(zero.localMargin, '超180元')
  assert.equal(zero.onlineMargin, '超140元')
  assert.match(zero.status, /暂无/)
  assert.equal(zero.onlineNext, '当前超出预算，先调整预算或报价。')
  const free = await calculate('object-comparison', {
    budget: 0,
    onlineTotal: 0,
    onlineOnTime: true,
  })
  assert.equal(free.onlineBalance, 0)
  assert.match(free.headline, /云印店/)
  const precise = await calculate('object-comparison', {
    budget: 200.25,
    onlineTotal: 139.9,
    onlineOnTime: true,
  })
  assert.equal(precise.onlineBalance, 60.35)
  const exact = await calculate('object-comparison', { budget: 180 })
  assert.equal(exact.localBalance, 0)
  assert.match(exact.headline, /街角店/)
  const below = await calculate('object-comparison', { budget: 179.99 })
  assert.equal(below.localBalance, -0.01)
  assert.match(below.status, /暂无/)
  const invalid = await calculate('object-comparison', { budget: -1, onlineOnTime: true })
  assert.equal(invalid.localBalance, null)
  assert.equal(invalid.onlineBalance, null)
  assert.match(invalid.headline, /先补预算/)
  const quoteUnknown = await calculate('object-comparison', {
    onlineTotal: null,
    onlineOnTime: true,
  })
  assert.equal(quoteUnknown.onlineBalance, null)
  assert.equal(quoteUnknown.onlineMargin, '')
  assert.equal(quoteUnknown.localBalance, 20)
  assert.match(quoteUnknown.headline, /街角店/)
})
test('coordination follows independent evidence and exposes contradictory completion', async () => {
  const initial = await calculate('action-home')
  assert.equal(initial.ready, false)
  const ready = await calculate('action-home', { keyConfirmed: true, holder: '阿青' })
  assert.equal(ready.ready, true)
  assert.match(ready.next, /阿青/)
  const absent = await calculate('action-home', { holder: ' ', keyConfirmed: true })
  assert.equal(absent.ready, false)
  assert.match(absent.headline, /明确/)
  const conflict = await calculate('action-home', { installed: true })
  assert.equal(conflict.tone, 'danger')
  assert.match(conflict.next, /不自动补齐/)
  assert.match(conflict.local, /不一致；先核实记录/)
  const complete = await calculate('action-home', { keyConfirmed: true, installed: true })
  assert.match(complete.headline, /完成/)
  assert.match(complete.local, /人工记录/)
})
test('withdrawing a coordination confirmation restores the current blocker rather than a completed next step', async () => {
  const confirmed = await calculate('action-home', { holder: '阿青', keyConfirmed: true })
  assert.equal(confirmed.headline, '周五17:30，带展品入场')
  assert.equal(confirmed.status, '可按时入场')
  assert.equal(confirmed.handoff, '阿青 · 已确认')
  assert.equal(confirmed.next, '阿青到东门值班室取钥匙，再开始布展。')
  const withdrawn = await calculate('action-home', { holder: '阿青', keyConfirmed: false })
  assert.equal(withdrawn.headline, '请阿青确认钥匙交接')
  assert.equal(withdrawn.status, '还差钥匙交接')
  assert.equal(withdrawn.handoff, '阿青 · 待确认')
  assert.equal(withdrawn.next, '请阿青与值班员确认周五17:30交接。')
})
test('spatial diagram uses the same physical width and exact threshold as the conclusion', async () => {
  const initial = await calculate('parameter-calculator')
  assert.equal(initial.aisle, 100)
  const boundary = await calculate('parameter-calculator', { depth: 150 })
  assert.equal(boundary.aisle, 90)
  assert.equal(boundary.tone, 'success')
  const narrow = await calculate('parameter-calculator', { depth: 160 })
  assert.equal(narrow.aisle, 80)
  assert.equal(narrow.tone, 'warning')
  assert.match(narrow.next, /少10cm/)
  for (const depth of [80, 140, 150, 160, 180]) {
    const r = await calculate('parameter-calculator', { depth })
    assert.equal(r.aisle + 60 + depth, 300)
    assert(Math.abs(r.tableX + r.tableW - 290) < 1e-9)
  }
  assert.equal(patterns['parameter-calculator'].artifact.stateSchema.fields[0].scope, 'view')
  const precise = await calculate('parameter-calculator', { depth: 149.5 })
  assert.equal(precise.aisle, 90.5)
  assert.equal(precise.headline, '90.5 cm 净通道')
  assert.equal(precise.next, '比目标多0.5cm；下一步核对门扇与转弯空间。')
  const unknown = await calculate('parameter-calculator', { depth: null })
  assert.equal(unknown.valid, false)
  assert.equal(unknown.aisle, null)
  assert.equal(unknown.headline, '先补尺寸')
  assert.equal(unknown.next, '填入实际深度后，再判断通道是否够宽。')
  const zero = await calculate('parameter-calculator', { depth: 0 })
  assert.equal(zero.valid, true)
  assert.equal(zero.aisle, 240)
  const tooLarge = await calculate('parameter-calculator', { depth: 241 })
  assert.equal(tooLarge.valid, false)
  assert.equal(tooLarge.aisle, null)
  assert.equal(tooLarge.headline, '请核对尺寸')
  const negative = await calculate('parameter-calculator', { depth: -1 })
  assert.equal(negative.valid, false)
  assert.equal(negative.aisle, null)
})
test('reading example remains a source note without invented interaction or chart', () => {
  const a = patterns['evidence-index'].artifact
  assert.deepEqual(a.calculations, [])
  assert.deepEqual(a.stateSchema.fields, [])
  assert.doesNotMatch(a.program, /Chart\(|Progress\(|Playback\(/)
  assert.match(a.program, /设备未承诺/)
})

test('author discovery publishes truthful save semantics and runnable example preview requests', () => {
  const store = { getWorkspace: () => ({ id: 'synthetic' }) }
  const start = experienceAuthor(store, 'synthetic', 'test', 'design-start', {
    intent: 'Compare two inputs',
  })
  assert.equal(start.saveModel.persistence, 'explicit-host-save')
  assert.equal(start.saveModel.ephemeralScope, 'view')
  assert.equal(start.saveModel.previewWrites, false)
  for (const id of Object.keys(patterns)) {
    const example = experienceAuthor(store, 'synthetic', 'test', 'experience-catalog', {
      example: id,
    })
    assert.equal(example.saveModel.persistence, 'explicit-host-save')
    assert.deepEqual(example.previewRequest, {
      target: { kind: 'example', example: id },
      width: 390,
      theme: 'light',
    })
    assert.ok(example.checks.length)
    assert.ok(example.mechanism)
    assert.ok(example.qa.counterexample || example.qa.maintenance)
    assert.equal(patternIndex.find((p) => p.id === id).qa, undefined)
  }
})
