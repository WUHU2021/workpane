import { Temporal } from '@js-temporal/polyfill'
import { t } from '../i18n.js'

export function timeProblem(value) {
  try {
    if (!value.local) {
      return { error: t('time-ui.please-select-the-date-and-time') }
    }
    const wall = Temporal.PlainDateTime.from(value.local)
    const early = wall.toZonedDateTime(value.zone, { disambiguation: 'earlier' })
    const late = wall.toZonedDateTime(value.zone, { disambiguation: 'later' })
    if (!early.toPlainDateTime().equals(wall) || !late.toPlainDateTime().equals(wall)) {
      return { error: t('time-ui.this-time-does-not-exist-because-of') }
    }
    return {
      ambiguous: !early.equals(late),
      instant: (value.fold === 'later' ? late : early).epochMilliseconds,
    }
  } catch {
    return { error: t('time-ui.the-date-or-time-zone-is-invalid') }
  }
}
