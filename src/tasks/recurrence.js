import { Temporal } from '@js-temporal/polyfill'
import { z } from 'zod'
import { dateInput, instant } from './time.js'

export const recurrenceInput = z.discriminatedUnion('frequency', [
  z
    .object({
      frequency: z.literal('interval'),
      amount: z.number().int().min(1).max(10080),
      unit: z.enum(['minutes', 'hours']),
      until: dateInput.optional(),
    })
    .strict(),
  z.object({ frequency: z.literal('daily'), until: dateInput.optional() }).strict(),
  z
    .object({
      frequency: z.literal('weekly'),
      weekdays: z
        .array(z.number().int().min(1).max(7))
        .min(1)
        .max(7)
        .describe('ISO weekdays: 1 = Monday, 7 = Sunday; do not repeat a day.'),
      until: dateInput.optional(),
    })
    .strict()
    .refine((rule) => new Set(rule.weekdays).size === rule.weekdays.length, '星期不可重复'),
  z
    .object({
      frequency: z.literal('monthly'),
      day: z.number().int().min(1).max(31),
      until: dateInput.optional(),
    })
    .strict(),
])

function localDate(at, zone) {
  return Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(zone).toPlainDate()
}

// Returns the first eligible instant strictly after the supplied cutoff.
export function nextOccurrence(schedule, after) {
  const { when, recurrence: rule } = schedule
  // Existing saved anchors are validated at write time.
  const anchor = instant(when)
  if (!rule) {
    return anchor > after ? anchor : null
  }
  const { zone } = when
  const end = rule.until && Temporal.PlainDate.from(rule.until)
  const withinEnd = (date) => !end || Temporal.PlainDate.compare(date, end) <= 0
  if (rule.frequency === 'interval') {
    const step = rule.amount * (rule.unit === 'hours' ? 3600000 : 60000)
    const next = anchor + Math.max(0, Math.floor((after - anchor) / step) + 1) * step
    return withinEnd(localDate(next, zone)) ? next : null
  }
  const anchorWall = Temporal.PlainDateTime.from(when.local)
  const anchorDate = anchorWall.toPlainDate()
  const cutoffDate = localDate(Math.max(after, anchor), zone)
  let day = Temporal.PlainDate.compare(anchorDate, cutoffDate) >= 0 ? anchorDate : cutoffDate
  // 62 days covers any monthly day even across February. DST gaps are skipped.
  for (let offset = 0; offset <= 62 && withinEnd(day); offset++, day = day.add({ days: 1 })) {
    if (
      (rule.frequency === 'weekly' && !rule.weekdays.includes(day.dayOfWeek)) ||
      (rule.frequency === 'monthly' && day.day !== rule.day)
    ) {
      continue
    }
    const wall = day.toPlainDateTime(anchorWall.toPlainTime())
    const candidate = wall.toZonedDateTime(zone, { disambiguation: when.fold ?? 'earlier' })
    if (!candidate.toPlainDateTime().equals(wall)) {
      continue
    }
    const at = candidate.epochMilliseconds
    if (at >= anchor && at > after) {
      return at
    }
  }
  return null
}
