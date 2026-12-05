import { t, locale } from '../i18n.js'

import {
  AlarmClock,
  Bell,
  BellRing,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  Clock3,
  Flag,
  Inbox,
  Info,
  MessageSquare,
  Plus,
  Sparkles,
} from 'lucide-react'
import { dateKey, deviceZone, localStamp, timeLabel } from './time-ui.jsx'
export const levelVisuals = {
  information: { icon: Info, tone: 'quiet' },
  normal: { icon: Bell, tone: 'blue' },
  time_sensitive: { icon: BellRing, tone: 'amber' },
  alarm: { icon: AlarmClock, tone: 'red' },
}
export function Symbol({ icon: Icon, label, tone = '', className = '' }) {
  return (
    <span
      className={'ux-symbol ' + tone + ' ' + className}
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon size={16} aria-hidden="true" />
    </span>
  )
}
export function PageHeading({ title, scope, onScope, actions }) {
  return (
    <header className="ux-page-heading">
      <div className="ux-title">
        <h1>{title}</h1>
        <div className="ux-heading-actions">{actions}</div>
      </div>
      {scope && onScope && (
        <button
          type="button"
          className="ux-scope"
          aria-label={t('design.select-workspace-range')}
          onClick={onScope}
        >
          <span>{scope}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
    </header>
  )
}
export function AddAction({ label, onClick, disabled, buttonRef }) {
  return (
    <button
      ref={buttonRef}
      className="ux-add"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Plus size={26} />
    </button>
  )
}
export function ViewTabs({ items, value, onChange, label }) {
  return (
    <nav className="ux-view-tabs" aria-label={label}>
      {items.map(([key, name, Icon, count]) => (
        <button
          type="button"
          key={key}
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) {
              return
            }
            event.preventDefault()
            const index = items.findIndex((item) => item[0] === key)
            const next =
              (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length
            event.currentTarget.parentElement.children[next]?.focus()
            onChange(items[next][0])
          }}
        >
          {Icon && <Icon size={17} aria-hidden="true" />}
          <span>{name}</span>
          {count > 0 && <small>{count}</small>}
        </button>
      ))}
    </nav>
  )
}
export function Property({
  icon: Icon,
  label,
  value,
  onClick,
  children,
  tone = '',
  ...triggerProps
}) {
  return (
    <div className={'ux-property ' + tone}>
      {onClick ? (
        <button type="button" onClick={onClick} {...triggerProps}>
          <Icon size={19} />
          <span>{label}</span>
          <strong>{value}</strong>
          <ChevronDown size={15} />
        </button>
      ) : (
        <div>
          <Icon size={19} />
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      )}
      {children}
    </div>
  )
}
export function EmptyState({ icon: Icon = Inbox, title, children }) {
  return (
    <div className="ux-empty">
      <Icon size={32} strokeWidth={1.3} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  )
}
export function dayLabel(date, timeZone = deviceZone()) {
  const today = dateKey(Date.now(), timeZone)
  const [year, month, day] = today.split('-').map(Number)
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
  if (date === today) {
    return t('design.today')
  }
  if (date === tomorrow) {
    return t('design.tomorrow')
  }
  const parsed = new Date(date + 'T12:00:00Z')
  return Number.isNaN(+parsed)
    ? date
    : parsed.toLocaleDateString(locale, {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
        ...(parsed.getUTCFullYear() !== year ? { year: 'numeric' } : {}),
      })
}
export function dueLabel(task) {
  if (!task.due) {
    return ''
  }
  if (task.due.type === 'date') {
    return dayLabel(task.due.date)
  }
  return localStamp(task.dueAt) || task.due.when.local.replace('T', ' ')
}
export function TaskSignals({ task, locationName, retained }) {
  const due = dueLabel(task)
  return (
    <div className="ux-signals">
      {due && (
        <span
          className={
            'ux-due' +
            (task.dueAt &&
            task.dueAt < Date.now() &&
            !['completed', 'cancelled'].includes(task.state)
              ? ' overdue'
              : '')
          }
        >
          <CalendarDays size={12} />
          {due}
        </span>
      )}
      {task.state === 'deferred' && task.deferUntil && (
        <span className={'ux-due' + (retained ? ' ux-reserved-signal' : '')}>
          <Clock3 size={12} />
          {t('experience-components.snoozed-until')} {dayLabel(dateKey(task.deferUntil))}{' '}
          {timeLabel(task.deferUntil, deviceZone(), false)}
        </span>
      )}
      {locationName && (
        <span className="ux-location" title={locationName}>
          <span className="ux-space-dot" />
          {locationName}
        </span>
      )}
      {task.priority === 'high' && (
        <Symbol icon={Flag} label={t('design.high-priority')} tone="amber" />
      )}
      {!!task.reminderCount && (
        <Symbol
          icon={Bell}
          label={t('design.0-reminders', task.reminderCount)}
          className={retained ? 'ux-reserved-signal' : ''}
        />
      )}
      {!!task.commentCount && (
        <Symbol icon={MessageSquare} label={t('design.0-remarks', task.commentCount)} />
      )}
    </div>
  )
}
export const taskViewIcons = { focus: Sparkles, all: Inbox, completed: CheckCheck }

export const taskGroupOrder = [
  t('experience-components.needs-my-decision'),
  t('design.there-s-a-deadline'),
  t('experience-components.to-do'),
  t('experience-components.waiting-on-others'),
  t('experience-components.deferred'),
  t('design.history'),
]
export function taskGroup(task) {
  if (['completed', 'cancelled'].includes(task.state)) {
    return t('design.history')
  }
  if (task.state === 'waiting_user') {
    return t('experience-components.needs-my-decision')
  }
  if (task.state === 'waiting_external') {
    return t('experience-components.waiting-on-others')
  }
  if (task.state === 'deferred' && task.deferUntil > Date.now()) {
    return t('experience-components.deferred')
  }
  return task.due ? t('design.there-s-a-deadline') : t('experience-components.to-do')
}
