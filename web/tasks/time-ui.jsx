import { t, locale } from '../i18n.js'
import { useEffect, useId, useState } from 'react'
import { Temporal } from '@js-temporal/polyfill'
export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export function useDeviceZone() {
  const [value, setValue] = useState(deviceZone)
  useEffect(() => {
    const check = () => setValue(deviceZone())
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    const timer = setInterval(check, 30000)
    return () => {
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
      clearInterval(timer)
    }
  }, [])
  return value
}
export function wallAt(epochMilliseconds, timeZone = deviceZone()) {
  const value =
    Temporal.Instant.fromEpochMilliseconds(epochMilliseconds).toZonedDateTimeISO(timeZone)
  const wall = value.toPlainDateTime()
  const early = wall.toZonedDateTime(timeZone, { disambiguation: 'earlier' })
  const late = wall.toZonedDateTime(timeZone, { disambiguation: 'later' })
  return {
    local: wall.toString({ smallestUnit: 'second' }),
    zone: timeZone,
    ...(!early.equals(late) && { fold: value.equals(early) ? 'earlier' : 'later' }),
  }
}
export function dateKey(value, timeZone = deviceZone()) {
  return Temporal.Instant.fromEpochMilliseconds(value)
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString()
}
export function zoneCode(value, timeZone = deviceZone()) {
  return (
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
      .formatToParts(new Date(value))
      .find((part) => part.type === 'timeZoneName')?.value || ''
  )
}
export function timeLabel(value, timeZone = deviceZone(), withDate = true, withZone = true) {
  const date = new Date(value)
  const clock = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  })
  const day = withDate
    ? date.toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone }) + ' '
    : ''
  const short = withZone ? zoneCode(value, timeZone) : ''
  return day + clock + (short ? ' ' + short : '')
}
export function validZone(value) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return Boolean(value)
  } catch {
    return false
  }
}
export function wallTime(delay = 15, timeZone = deviceZone(), tomorrow = false) {
  const now = Temporal.Now.zonedDateTimeISO(timeZone)
  if (tomorrow) {
    const day = now.toPlainDate().add({ days: 1 })
    return { local: day.toString() + 'T09:00', zone: timeZone }
  }
  const next = now.add({ minutes: delay }).round({ smallestUnit: 'minute', roundingMode: 'floor' })
  const result = wallAt(next.epochMilliseconds, timeZone)
  return { ...result, local: result.local.slice(0, 16) }
}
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
export function ZoneField({ value, onChange }) {
  const id = useId()
  const zones = Intl.supportedValuesOf?.('timeZone') || [deviceZone()]
  return (
    <label>
      {t('time-ui.time-zone-searchable')}
      <input list={id} value={value} onChange={(e) => onChange(e.target.value)} required />
      <datalist id={id}>
        {[...new Set(['UTC', ...zones])].map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </label>
  )
}
export function zoneName(value) {
  try {
    return (
      new Intl.DateTimeFormat(locale, { timeZone: value, timeZoneName: 'longGeneric' })
        .formatToParts(new Date())
        .find((x) => x.type === 'timeZoneName')?.value || value
    )
  } catch {
    return value
  }
}
export function FriendlyTime({ value, onChange, required = true }) {
  const name = useId()
  const result = timeProblem(value)
  return (
    <div className="task-form">
      <label>
        {t('time-ui.local-date-time')}
        <input
          type="datetime-local"
          step="1"
          required={required}
          value={value.local}
          onChange={(e) => onChange({ ...value, local: e.target.value, fold: undefined })}
        />
      </label>
      <small className="task-meta">
        {zoneName(value.zone)} {t('time-ui.time-frame-arrangements')}
      </small>
      {result.ambiguous && (
        <fieldset className="task-time">
          <legend>{t('time-ui.this-time-is-twice-choose')}</legend>
          {['earlier', 'later'].map((v, i) => (
            <label key={v} className="task-checkbox">
              <input
                required
                type="radio"
                name={name}
                checked={value.fold === v}
                onChange={() => onChange({ ...value, fold: v })}
              />
              {i ? t('time-ui.second-after-switch') : t('time-ui.first-before-switching')}
            </label>
          ))}
        </fieldset>
      )}
      {result.error && (
        <p role="alert" className="task-error">
          {result.error}
        </p>
      )}
    </div>
  )
}
export const localStamp = (value) => (value ? timeLabel(value) : '')
export function relativeTime(value, timeZone = deviceZone()) {
  const mins = Math.round((value - Date.now()) / 60000)
  if (Math.abs(mins) < 1) {
    return t('time-ui.just-now')
  }
  if (Math.abs(mins) < 60) {
    return mins > 0 ? t('time-ui.0-in-a-minute', mins) : t('time-ui.0-a-minute-ago', -mins)
  }
  return timeLabel(value, timeZone, dateKey(value, timeZone) !== dateKey(Date.now(), timeZone))
}
