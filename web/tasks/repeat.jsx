import { t, locale } from '../i18n.js'
import { useState } from 'react'
import { QuickChoices } from './fields.jsx'

const weekdays = [
  t('repeat.monday'),
  t('repeat.tuesday'),
  t('repeat.wednesday'),
  t('repeat.thursday'),
  t('repeat.friday'),
  t('repeat.saturday'),
  t('repeat.sunday'),
]
export function repeatLabel(rule) {
  if (!rule) {
    return t('repeat.once')
  }
  const cadence =
    rule.frequency === 'interval'
      ? t(
          'repeat.every-0-1',
          rule.amount,
          rule.unit === 'hours' ? t('repeat.hours') : t('repeat.min'),
        )
      : rule.frequency === 'daily'
        ? t('repeat.daily')
        : rule.frequency === 'weekly'
          ? t('repeat.weekly') +
            new Intl.ListFormat(locale, { type: 'unit' }).format(
              rule.weekdays.map((day) => weekdays[day - 1]),
            )
          : t('repeat.monthly-0-day', rule.day)
  return rule.until ? cadence + t('repeat.to') + rule.until : cadence
}

export function RepeatFields({ value, onChange, linked, when }) {
  const [hasEnd, setHasEnd] = useState(Boolean(value?.until))
  const options = [
    ['', t('repeat.once')],
    ['interval', t('repeat.interval')],
    ['daily', t('repeat.daily')],
    ['weekly', t('repeat.weekly-2')],
    ['monthly', t('repeat.monthly')],
  ]
  const change = (fields) => onChange({ ...value, ...fields })
  function choose(frequency) {
    if (!frequency) {
      onChange(null)
      setHasEnd(false)
      return
    }
    const anchor = new Date(when.local.slice(0, 10) + 'T00:00:00Z')
    const shape =
      frequency === 'interval'
        ? { amount: 1, unit: 'hours' }
        : frequency === 'weekly'
          ? { weekdays: [anchor.getUTCDay() || 7] }
          : frequency === 'monthly'
            ? { day: anchor.getUTCDate() || 1 }
            : {}
    onChange({ frequency, ...shape, ...(value?.until ? { until: value.until } : {}) })
  }
  return (
    <fieldset className="task-form ux-repeat-fields">
      <legend>{t('repeat.repeat-frequency')}</legend>
      <QuickChoices
        label={t('repeat.repeat-frequency')}
        value={value?.frequency || ''}
        options={options}
        onChange={choose}
      />
      {value?.frequency === 'interval' && (
        <div className="task-row">
          <label>
            {t('repeat.every')}
            <input
              type="number"
              required
              min="1"
              max="10080"
              value={value.amount || ''}
              onChange={(event) => change({ amount: Number(event.target.value) })}
            />
          </label>
          <label>
            {t('repeat.units')}
            <select value={value.unit} onChange={(event) => change({ unit: event.target.value })}>
              <option value="minutes">{t('repeat.min')}</option>
              <option value="hours">{t('repeat.hours')}</option>
            </select>
          </label>
        </div>
      )}
      {value?.frequency === 'weekly' && (
        <div className="quick-choices" role="group" aria-label={t('repeat.weeks')}>
          {weekdays.map((name, index) => {
            const day = index + 1
            const selected = value.weekdays.includes(day)
            return (
              <button
                key={day}
                type="button"
                aria-pressed={selected}
                aria-disabled={(selected && value.weekdays.length === 1) || undefined}
                onClick={() => {
                  if (selected && value.weekdays.length === 1) {
                    return
                  }
                  change({
                    weekdays: selected
                      ? value.weekdays.filter((current) => current !== day)
                      : [...value.weekdays, day].sort(),
                  })
                }}
              >
                {name}
              </button>
            )
          })}
        </div>
      )}
      {value?.frequency === 'monthly' && (
        <label>
          {t('repeat.monthly-date')}
          <input
            type="number"
            min="1"
            max="31"
            required
            value={value.day || ''}
            onChange={(event) => change({ day: Number(event.target.value) })}
          />
        </label>
      )}
      {value && (
        <label>
          {t('push-settings.end')}
          <select
            value={hasEnd ? 'date' : 'stop'}
            onChange={(event) => {
              setHasEnd(event.target.value === 'date')
              if (event.target.value !== 'date') {
                change({ until: undefined })
              }
            }}
          >
            <option value="stop">
              {linked
                ? t('repeat.when-the-task-is-completed-or-cancelled')
                : t('repeat.manually-cancel')}
            </option>
            <option value="date">{t('repeat.specifies-the-end-date')}</option>
          </select>
        </label>
      )}
      {value && hasEnd && (
        <label>
          {t('repeat.end-date')}
          <input
            type="date"
            min={when.local.slice(0, 10)}
            required
            value={value.until || ''}
            onChange={(event) => change({ until: event.target.value || undefined })}
          />
        </label>
      )}
    </fieldset>
  )
}
