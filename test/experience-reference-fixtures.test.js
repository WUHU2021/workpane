import test from 'node:test'
import assert from 'node:assert/strict'
import {
  referenceFixtures,
  household,
  travel,
  procurement,
  launch,
  probability,
  queue,
  room,
} from '../docs/examples/experience-reference-fixtures.js'
import { executeCalculations } from '../src/experience/calculation-core.js'
import { validateArtifact } from '../src/experience/engine.js'
import { createIsolatedValidator } from '../src/experience/engine-worker.js'
const initial = (f) =>
  Object.fromEntries(f.artifact.stateSchema.fields.map((x) => [x.id, x.initial]))
const result = async (f, patch = {}) =>
  (await executeCalculations(f.artifact, { ...initial(f), ...patch })).values
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)

test('seven reference artifacts pass actual isolated validation with calculation dependency scopes', async () => {
  const validator = createIsolatedValidator()
  try {
    assert.equal(referenceFixtures.length, 7)
    for (const f of referenceFixtures) {
      const report = await validator.validate(f.artifact)
      assert.deepEqual(report.diagnostics, [], f.id)
      assert.equal(report.artifact.program, f.artifact.program)
      for (const c of f.artifact.calculations) {
        const scope = report.index.find((x) => x.id === '$derived_' + c.id)
        assert.ok(scope, `${f.id} calculation scope`)
        assert.deepEqual(
          scope.dependencies,
          c.inputs.map((x) => '$' + x),
        )
      }
    }
  } finally {
    validator.close()
  }
})

for (const f of referenceFixtures) {
  test(`${f.id}: declared key changes calculate, and validate with typed outputs`, async () => {
    for (const check of f.checks) {
      const values = await result(f, check.state)
      const value = values['derived_' + check.derived]
      for (const [key, expected] of Object.entries(check.expected)) {
        if (typeof expected === 'number') {
          near(value[key], expected)
        } else {
          assert.deepEqual(value[key], expected, `${f.id}/${check.name}/${key}`)
        }
      }
      assert.deepEqual(
        validateArtifact(f.artifact, { derivedValues: values }).diagnostics,
        [],
        `${f.id}/${check.name}`,
      )
    }
  })
}

test('household confirmation never advances the actual inspection stage', async () => {
  const { derived_visit: v } = await result(household, {
    host: 'Mia',
    leave: true,
    appointment: true,
  })
  assert.equal(v.ready, true)
  assert.equal(v.steps[0].status, 'current')
  assert.equal(v.steps[1].status, 'pending')
  const { derived_visit: reopened } = await result(household, {
    host: 'Mia',
    leave: false,
    appointment: true,
  })
  assert.equal(reopened.next, '落实请假或在家安排')
})
test('travel unknown fees remain unknown and added evidence preserves distinct risks', async () => {
  const { derived_travel: a } = await result(travel)
  assert.equal(a.cards[0].total, null)
  assert.equal(a.cards[0].price, '$750+')
  assert.equal(a.cards[1].total, null)
  const { derived_travel: b } = await result(travel, {
    update: true,
    bayTax: 46,
    pineActivity: 115,
  })
  assert.equal(b.cards.find((x) => x.id === 'bay').total, 816)
  assert.equal(b.cards.find((x) => x.id === 'bay').cancel, '已过全退截止')
  assert.equal(b.cards.find((x) => x.id === 'meadow').total, 865)
  assert.equal(b.cards.find((x) => x.id === 'pine').total, 865)
})
test('procurement counts per-order freight and does not substitute zero for unknown', async () => {
  const { derived_procurement: base } = await result(procurement)
  assert.equal(base.rows[0].total, 4 * 780 + 60)
  assert.equal(base.rows[0].remaining, 420)
  assert.equal(base.feasible, 4)
  const { derived_procurement: unknown } = await result(procurement, {
    quantity: 5,
    budget: 4200,
    expedite: true,
  })
  assert.ok(unknown.pending > 0)
  assert.equal(unknown.rows[0].total, 4 * 780 + 60 + 920)
  const { derived_procurement: one } = await result(procurement, {
    quantity: 5,
    budget: 4200,
    shipping: 80,
    expedite: true,
    mix: false,
  })
  assert.equal(one.feasible, 1)
  assert.equal(one.rows[0].total, 5 * 690 + 80 + 120)
})
test('launch identifies changed critical dependency and optional G never gates publication', async () => {
  const { derived_launch: a } = await result(launch)
  assert.equal(a.release, '4月16日')
  assert.equal(a.chain, 'C → D → E → F')
  const { derived_launch: b } = await result(launch, { apiDays: 6, miaAbsent: true })
  assert.equal(b.release, '4月19日')
  assert.equal(b.chain, 'A → B → E → F')
  assert.equal(b.rows.find((x) => x.id === 'B').end, 14)
  assert.equal(b.rows.find((x) => x.id === 'E').start, 15)
})
test('probability partitions population and changes the conditional denominator', async () => {
  const { derived_probability: a } = await result(probability)
  assert.equal(a.bad + a.good, 1000)
  assert.equal(a.total, 67)
  near(a.share, (18 / 67) * 100)
  assert.equal(
    a.matrix.reduce((sum, c) => sum + c.value, 0),
    1000,
  )
  const { derived_probability: b } = await result(probability, { prevalence: 0.2 })
  near(b.share, (1.8 / 51.7) * 100)
  const { derived_probability: perfect } = await result(probability, { falsePositive: 0 })
  assert.equal(perfect.share, 100)
})
test('queue uses exact event boundaries and FCFS ordering at the surge', async () => {
  const { derived_queue: base } = await result(queue)
  assert.equal(base.mean, 15.4)
  assert.equal(base.max, 29)
  assert.equal(base.end, 44)
  const { derived_queue: boundary } = await result(queue, { clock: 3 })
  assert.equal(boundary.left, 1)
  assert.equal(boundary.slots[0].person, '#2')
  const { derived_queue: surge } = await result(queue, { clock: 6, surge: true, counters: 2 })
  assert.equal(surge.left, 4)
  assert.equal(surge.waitingCount, 8)
  assert.match(surge.waiting, /#9 · #16 · #17 · #18 · #19 · #20$/)
  const { derived_queue: fast } = await result(queue, { speed: 2 })
  assert.ok(fast.mean < base.mean)
  assert.ok(fast.end < base.end)
})
test('room uses metric geometry, preserves A and distinguishes blocked paths from collisions', async () => {
  const original = initial(room).furnitureB
  const changed = (patch) =>
    original.map((row) => (row.id === 'sofa' ? { ...row, ...patch } : { ...row }))
  const { derived_room: a } = await result(room)
  const { derived_room: b } = await result(room, { plan: 'B' })
  near(b.area - a.area, 0.54)
  assert.equal(a.route, true)
  assert.equal(b.route, true)
  const { derived_room: rotated } = await result(room, {
    plan: 'B',
    furnitureB: changed({ rotated: true }),
  })
  assert.equal(rotated.valid, false)
  assert.match(rotated.status, /书桌.*大沙发|大沙发.*书桌/)
  const { derived_room: blocked } = await result(room, {
    plan: 'B',
    furnitureB: changed({ y: 1.15 }),
  })
  assert.equal(blocked.valid, true)
  assert.equal(blocked.route, false)
  const { derived_room: back } = await result(room, {
    plan: 'A',
    furnitureB: changed({ x: 3.5, y: 2.5, rotated: true }),
  })
  assert.deepEqual(back, a)
  // Independently verify every displayed segment sweeps a clear 60cm-wide square.
  for (const [value, rows] of [
    [a, original.map((r) => (r.id === 'sofa' ? { ...r, w: 1.8, h: 0.8 } : r))],
    [b, original],
  ]) {
    const points = [...value.routePath.matchAll(/[ML]([\d.-]+),([\d.-]+)/g)].map((m) => [
      (Number(m[1]) - 10) / 70,
      (220 - Number(m[2])) / 70,
    ])
    assert.ok(points.length > 1)
    near(points[0][0], 3.5)
    near(points[0][1], 0.3)
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1]
      const [nx, ny] = points[i]
      assert.ok(x === nx || y === ny)
      const sweep = {
        x: Math.min(x, nx) - 0.3,
        y: Math.min(y, ny) - 0.3,
        w: Math.abs(x - nx) + 0.6,
        h: Math.abs(y - ny) + 0.6,
      }
      assert.ok(
        sweep.x >= -1e-8 &&
          sweep.y >= -1e-8 &&
          sweep.x + sweep.w <= 4 + 1e-8 &&
          sweep.y + sweep.h <= 3 + 1e-8,
      )
      for (const obstacle of [...rows, { x: 1, y: 2.8, w: 2, h: 0.2 }]) {
        assert.equal(
          sweep.x < obstacle.x + obstacle.w - 1e-8 &&
            sweep.x + sweep.w > obstacle.x + 1e-8 &&
            sweep.y < obstacle.y + obstacle.h - 1e-8 &&
            sweep.y + sweep.h > obstacle.y + 1e-8,
          false,
        )
      }
    }
  }
})
