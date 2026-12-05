import { t } from '../i18n.js'
import { repeatLabel } from './repeat.jsx'
import { SwipeRow } from './swipe-row.jsx'

import { Trash2, CheckCheck, ChevronRight, Link2 } from 'lucide-react'
import { dayLabel, levelVisuals, Symbol } from './design.jsx'
import { dateKey, relativeTime, timeLabel, zoneCode } from './time-ui.jsx'
import { levels } from './common.jsx'
export const noticeHandled = (item) => item.acknowledgedAt || item.openedAt
export function NoticeFeed({
  items,
  plans,
  view,
  timeZone,
  open,
  openPlan,
  ack,
  busy,
  removePlan,
}) {
  const groups = new Map()
  function add(name, item, plan = false) {
    if (!groups.has(name)) {
      groups.set(name, [])
    }
    groups.get(name).push({ item, plan })
  }
  for (const item of items) {
    add(dayLabel(dateKey(item.scheduledAt, timeZone), timeZone), item)
  }
  for (const item of plans) {
    add(
      item.state === 'paused'
        ? t('notice-feed.paused')
        : dayLabel(dateKey(item.scheduledAt, timeZone), timeZone),
      item,
      true,
    )
  }
  return [...groups].map(([name, rows]) => (
    <div className="ux-feed-group" key={name}>
      <h2>{name}</h2>
      <ul className={'notice-list' + (view === 'upcoming' ? ' ux-upcoming-timeline' : '')}>
        {rows.map(({ item, plan }) => {
          const level = plan ? item.schedule.level : item.level
          const title = plan ? item.schedule.title : item.title
          const done = !plan && noticeHandled(item)
          const { icon: Icon, tone } = levelVisuals[level]
          return (
            <SwipeRow
              key={item.id}
              disabled={busy}
              className={done ? 'is-read' : ''}
              left={
                view === 'upcoming' && plan && item.state !== 'cancelled'
                  ? {
                      label: t('experience-components.delete'),
                      icon: Trash2,
                      tone: 'danger',
                      run: () => removePlan(item),
                    }
                  : view === 'inbox' && !plan && !done
                    ? { label: t('notice-feed.read'), icon: CheckCheck, run: () => ack(item) }
                    : null
              }
            >
              <div className="ux-notice">
                <button
                  className="notice-row"
                  aria-label={
                    (plan ? t('notice-feed.view-reminder') : t('notice-feed.view-notifications')) +
                    title
                  }
                  onClick={() => (plan ? openPlan(item) : open(item.id))}
                >
                  {view === 'upcoming' && item.state === 'paused' ? (
                    <span className="ux-clock">{t('notice-feed.paused')}</span>
                  ) : view === 'upcoming' ? (
                    <time className="ux-clock" dateTime={new Date(item.scheduledAt).toISOString()}>
                      {timeLabel(item.scheduledAt, timeZone, false, false)}
                      <small>{zoneCode(item.scheduledAt, timeZone)}</small>
                    </time>
                  ) : (
                    <span
                      className={'ux-notice-icon ' + tone}
                      role="img"
                      aria-label={levels[level]}
                    >
                      <Icon size={20} />
                    </span>
                  )}
                  <span className="ux-notice-copy">
                    <span className="notice-row-title">{title}</span>
                    <span className="ux-notice-meta">
                      {view !== 'upcoming' && (
                        <time
                          dateTime={new Date(item.scheduledAt).toISOString()}
                          title={timeLabel(item.scheduledAt, timeZone)}
                        >
                          {relativeTime(item.scheduledAt, timeZone)}
                        </time>
                      )}
                      {item.taskId && (
                        <Symbol icon={Link2} label={t('experience-components.linked-task')} />
                      )}
                      {view === 'upcoming' && (
                        <Symbol icon={Icon} label={levels[level]} tone={tone} />
                      )}
                      {plan && item.schedule.recurrence && (
                        <span>{repeatLabel(item.schedule.recurrence)}</span>
                      )}
                      {plan && item.state === 'cancelled' && (
                        <span>{t('notice-feed.stopped')}</span>
                      )}
                    </span>
                  </span>
                </button>
                {!plan && !done && (
                  <button
                    className="ux-receipt read"
                    disabled={busy}
                    aria-label={t('notice-feed.mark-as-read') + title}
                    title={t('notice-feed.mark-as-read-2')}
                    onClick={() => ack(item)}
                  >
                    <CheckCheck size={18} />
                  </button>
                )}
                {done && (
                  <Symbol
                    icon={CheckCheck}
                    label={item.acknowledgedAt ? t('notice-feed.confirmed') : t('notice-feed.read')}
                    className="ux-handled"
                  />
                )}
                {plan && <ChevronRight size={15} className="ux-row-chevron" aria-hidden="true" />}
              </div>
            </SwipeRow>
          )
        })}
      </ul>
    </div>
  ))
}
