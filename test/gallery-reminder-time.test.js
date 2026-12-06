import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTaskRoutes } from '../web/gallery/task-api.js'

test('Gallery reminders schedule in the chosen zone and occurrence', () => {
  const plans = []
  const routes = createTaskRoutes({ plans, tasks: [], notices: [], workspaces: [] })
  const save = (when) => routes.writes['reminders/save']({ schedule: { title: 'Example', when } })
  const tokyo = save({ local: '2028-01-12T10:00', zone: 'Asia/Tokyo' })
  const anchor = Date.parse('2028-01-12T01:00:00Z')
  assert.equal(tokyo.scheduledAt, anchor)
  assert.equal(tokyo.nextOccurrence.scheduledAt, anchor)

  const fold = { local: '2027-11-07T01:30', zone: 'America/New_York' }
  assert.equal(save(fold), null)
  const first = save({ ...fold, fold: 'earlier' })
  const second = save({ ...fold, fold: 'later' })
  assert.equal(first.scheduledAt, Date.parse('2027-11-07T05:30:00Z'))
  assert.equal(second.scheduledAt, Date.parse('2027-11-07T06:30:00Z'))

  const gap = { local: '2027-03-14T02:30', zone: 'America/New_York' }
  assert.equal(routes.writes['reminders/save']({ id: tokyo.id, schedule: { when: gap } }), null)
  assert.equal(plans.length, 3)
  assert.equal(
    routes.reads['reminders/item'](new URLSearchParams({ id: tokyo.id })).scheduledAt,
    anchor,
  )
})
