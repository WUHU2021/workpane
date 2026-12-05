import { t } from '../i18n.js'
import { useState } from 'react'
import { Clock3 } from 'lucide-react'
import {
  FriendlyTime,
  validZone,
  wallTime,
  ZoneField,
  deviceZone,
  timeProblem,
  wallAt,
} from './time-ui.jsx'

export function QuickChoices({ label, options, value, onChange }) {
  return (
    <div className="quick-choices" role="group" aria-label={label}>
      {options.map(([key, title]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {title}
        </button>
      ))}
    </div>
  )
}

export function DueFields({ value, onChange, onPreset }) {
  const zone = deviceZone()
  const [explicitZone, setExplicitZone] = useState(false)
  const instant = value?.when && timeProblem(value.when).instant
  const when =
    value?.when &&
    (!explicitZone && value.when.zone !== zone && instant !== undefined
      ? wallAt(instant, zone)
      : value.when)
  const currentZone = when?.zone || (explicitZone ? value?.zone : zone) || zone
  const presetZone = validZone(currentZone) ? currentZone : zone
  const today = wallTime(0, zone).local.slice(0, 10)
  const tomorrow = wallTime(0, zone, true).local.slice(0, 10)
  const current =
    value?.type === 'date'
      ? value.date === today
        ? 'today'
        : value.date === tomorrow
          ? 'tomorrow'
          : 'custom'
      : value === null
        ? 'none'
        : ''
  const [showDate, setShowDate] = useState(current === 'custom')
  const [showTime, setShowTime] = useState(value?.type === 'time')
  function choose(option) {
    setExplicitZone(false)
    setShowDate(option === 'custom')
    setShowTime(false)
    if (option === 'custom') {
      return
    }
    const selected =
      option === 'none' ? null : { type: 'date', date: option === 'today' ? today : tomorrow, zone }
    onChange(selected)
    onPreset?.(selected)
  }
  return (
    <div className="task-form due-fields">
      <QuickChoices
        label={t('fields.cutout-shortcut-options')}
        value={showTime ? '' : showDate ? 'custom' : current}
        onChange={choose}
        options={[
          ['today', t('design.today')],
          ['tomorrow', t('design.tomorrow')],
          ['none', t('fields.no-date')],
          ['custom', t('fields.another-date')],
        ]}
      />
      {showDate && !showTime && (
        <label>
          {t('fields.deadline')}
          <input
            type="date"
            required
            value={value?.date || ''}
            onChange={(e) =>
              onChange(
                e.target.value ? { type: 'date', date: e.target.value, zone: currentZone } : null,
              )
            }
          />
        </label>
      )}
      <button
        type="button"
        className="field-toggle"
        aria-expanded={showTime}
        onClick={() => {
          if (!showTime) {
            const when = wallTime(60, presetZone)
            if (value?.date) {
              when.local = value.date + when.local.slice(10)
              delete when.fold
            }
            onChange({ type: 'time', when })
          } else if (when) {
            onChange({ type: 'date', date: when.local.slice(0, 10), zone: currentZone })
          }
          setShowTime(!showTime)
        }}
      >
        <Clock3 size={16} /> {t('fields.specific-moments')}
      </button>
      {showTime && when && (
        <FriendlyTime value={when} onChange={(when) => onChange({ type: 'time', when })} />
      )}
      {(showDate || showTime) && (
        <details className="property-disclosure">
          <summary>{t('fields.time-zone')}</summary>
          <ZoneField
            value={currentZone}
            onChange={(timeZone) => {
              setExplicitZone(true)
              if (showTime && when) {
                onChange({ type: 'time', when: { ...when, zone: timeZone, fold: undefined } })
              } else if (value?.date) {
                onChange({ ...value, zone: timeZone })
              }
            }}
          />
        </details>
      )}
    </div>
  )
}
