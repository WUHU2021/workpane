import { Temporal } from '@js-temporal/polyfill'
import { z } from 'zod'
import { Problem } from '../store.js'

export const zoneInput = z
  .string()
  .max(100)
  .refine((value) => {
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) {
      return false
    }
    try {
      new Intl.DateTimeFormat('en', { timeZone: value })
      return true
    } catch {
      return false
    }
  }, '请选择有效的 IANA 时区')
export const dateInput = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    try {
      return Temporal.PlainDate.from(value).year > 0
    } catch {
      return false
    }
  }, '日期无效')
export const whenInput = z
  .object({
    local: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/),
    zone: zoneInput,
    fold: z.enum(['earlier', 'later']).optional(),
  })
  .strict()

const timeProblem = (code, path, message, remedy) =>
  Object.assign(new Problem(400, message), {
    operationCode: code,
    operationPath: path,
    operationRemedy: remedy,
  })

export function instant({ local, zone, fold }, path = 'schedule.when') {
  let wall
  try {
    wall = Temporal.PlainDateTime.from(local)
  } catch {
    throw timeProblem(
      'INVALID_LOCAL_TIME',
      path + '.local',
      '日期或时间无效。',
      'Use a valid local date and time without an offset.',
    )
  }
  const earlier = wall.toZonedDateTime(zone, { disambiguation: 'earlier' })
  const later = wall.toZonedDateTime(zone, { disambiguation: 'later' })
  if (!earlier.toPlainDateTime().equals(wall) || !later.toPlainDateTime().equals(wall)) {
    throw timeProblem(
      'LOCAL_TIME_GAP',
      path + '.local',
      '这个当地时间因夏令时跳时而不存在。请选择另一个时间。',
      'Choose an existing local time in this zone.',
    )
  }
  if (!earlier.equals(later) && !fold) {
    throw timeProblem(
      'LOCAL_TIME_AMBIGUOUS',
      path + '.fold',
      '这个当地时间出现两次，请选择第一次或第二次。',
      'Set fold to earlier or later based on the user’s intent.',
    )
  }
  return (fold === 'later' ? later : earlier).epochMilliseconds
}

export function quietEnd(now, prefs) {
  if (!prefs.quietStart || !prefs.quietEnd) {
    return now
  }
  const local = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(prefs.zone)
  const time = local.toPlainTime().toString().slice(0, 5)
  const { quietStart: start, quietEnd: end } = prefs
  const wraps = start > end
  if (!(wraps ? time >= start || time < end : time >= start && time < end)) {
    return now
  }
  const date = wraps && time >= start ? local.toPlainDate().add({ days: 1 }) : local.toPlainDate()
  // On a short day, release at the next valid wall time. On a long day, defer through the second occurrence.
  return date
    .toPlainDateTime(Temporal.PlainTime.from(end))
    .toZonedDateTime(prefs.zone, { disambiguation: 'later' }).epochMilliseconds
}

export function dateToday(now, zone) {
  return Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(zone)
    .toPlainDate()
    .toString()
}
