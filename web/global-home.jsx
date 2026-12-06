import { LoadingPlaceholder } from './loading-feedback.jsx'
import { appHref, appRequest, galleryMode } from './browser-runtime.js'
import { t, locale } from './i18n.js'
import { useEffect, useState } from 'react'
import { Bell, CheckSquare, ChevronRight, LayoutTemplate } from 'lucide-react'
import { WorkspaceIcon } from './workspace-icon.jsx'
import { ShellBar } from './mobile-ui.jsx'
import { InstallHelp } from './pwa.jsx'
import { query, useResource } from './tasks/common.jsx'
import { dueLabel, taskGroup, taskGroupOrder } from './tasks/design.jsx'
import { dateKey, timeLabel, useDeviceZone } from './tasks/time-ui.jsx'
import './global-home.css'

async function readShell(path, signal) {
  const response = await appRequest(path, { signal })
  if (!response.ok) {
    const error = new Error(t('global-home.can-t-load-this-right-now'))
    error.status = response.status
    throw error
  }
  return response.json()
}
function ReadStatus({ resource }) {
  if (resource.error) {
    return (
      <div className="home-read-status" role="status">
        <span>
          {resource.data
            ? t('global-home.update-failed-still-displays-last-entries')
            : resource.error}
        </span>
        <button type="button" onClick={resource.load}>
          {t('assets.try-again')}
        </button>
      </div>
    )
  }
  if (!resource.data) {
    return <LoadingPlaceholder label={t('global-home.loading')} shape="list" />
  }
  return null
}
function taskHint(item, timeZone) {
  if (taskGroup(item) === t('experience-components.needs-my-decision')) {
    return t('experience-components.needs-my-decision')
  }
  const label = dueLabel(item)
  const overdue = item.dueAt
    ? item.dueAt < Date.now()
    : item.due?.type === 'date' && item.due.date < dateKey(Date.now(), timeZone)
  return overdue ? t('global-home.overdue') + label : label
}
function HomeLink({ href, id, icon: Icon, workspace, title, secondary }) {
  return (
    <a className="home-row" href={appHref(href)} data-core-focus={id}>
      {workspace ? <WorkspaceIcon icon={workspace.icon} /> : <Icon size={19} aria-hidden="true" />}
      <span>
        <strong>{title}</strong>
        {secondary && <small>{secondary}</small>}
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </a>
  )
}
function Heading({ title, href, label }) {
  return (
    <div className="home-section-heading">
      <h2>{title}</h2>
      {href && (
        <a href={appHref(href)}>
          {label}
          <ChevronRight size={15} aria-hidden="true" />
        </a>
      )}
    </div>
  )
}
export default function GlobalHome({ install, active }) {
  const timeZone = useDeviceZone()
  const version = useResource('/api/version', active ? 30000 : 0, 'home-version', readShell)
  const workspaces = useResource(
    '/api/workspaces?status=active',
    active ? 30000 : 0,
    'home-workspaces',
    readShell,
  )
  const enabled = version.data?.tasks === true
  const focus = useResource(
    enabled ? query('tasks', { view: 'focus', zone: timeZone }) : null,
    active ? 15000 : 0,
    'home-focus',
  )
  const upcoming = useResource(
    enabled ? query('notifications', { view: 'upcoming' }) : null,
    active ? 15000 : 0,
    'home-upcoming',
  )
  const inbox = useResource(
    enabled ? query('notifications', { view: 'inbox' }) : null,
    active ? 15000 : 0,
    'home-inbox',
  )
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    window.addEventListener('online', change)
    window.addEventListener('offline', change)
    return () => {
      window.removeEventListener('online', change)
      window.removeEventListener('offline', change)
    }
  }, [])
  const tasks = focus.data?.items || []
  const visibleTasks = taskGroupOrder
    .flatMap((group) => tasks.filter((item) => taskGroup(item) === group))
    .slice(0, 3)
  const plan = upcoming.data?.plans.find(
    (item) => item.runState === 'scheduled' && item.scheduledAt > Date.now(),
  )
  const notice = inbox.data?.history[0]
  const loaded = Boolean(workspaces.data || focus.data || upcoming.data || inbox.data)
  const spaces = workspaces.data?.slice(0, 4) || []
  return (
    <div className="global-home craft-theme">
      <ShellBar current="home" tasks={version.data?.tasks !== false} />
      <main className="home-content">
        <h1 tabIndex={-1}>{t('global-home.home')}</h1>
        <p className="home-date">
          {new Intl.DateTimeFormat(locale, {
            month: 'long',
            day: 'numeric',
            weekday: 'long',
            timeZone,
          }).format(new Date())}
        </p>
        {galleryMode && (
          <p className="gallery-notice">
            <span>
              {t('gallery.demo-label')} · {t('gallery.local-demo-hint')}
            </span>
            <a
              href={
                locale === 'zh-CN'
                  ? 'https://github.com/ltxom/workpane/blob/main/README.zh-CN.md'
                  : 'https://github.com/ltxom/workpane#start-locally'
              }
            >
              {t('gallery.install')}
            </a>
            {import.meta.env.PROD && <a href="./licenses/NOTICES.txt">{t('gallery.licenses')}</a>}
          </p>
        )}

        {!online && (
          <p className="home-read-status" role="status">
            {loaded
              ? t('global-home.offline-the-contents-are-still-available')
              : t('global-home.offline-the-link-will-be-posted-on')}
          </p>
        )}
        <ReadStatus resource={version} />
        {enabled && (
          <section aria-label={t('global-home.pending-attention')}>
            <Heading
              title={t('global-home.pending-attention')}
              href={appHref('/tasks')}
              label={t('global-home.view-tasks')}
            />
            <ReadStatus resource={focus} />
            {focus.data && !visibleTasks.length && (
              <p className="home-empty">{t('global-home.there-is-no-mandate-for-attention')}</p>
            )}
            {!!visibleTasks.length && (
              <ul>
                {visibleTasks.map((item) => (
                  <li key={item.id}>
                    <HomeLink
                      href={
                        '/' +
                        query('tasks', { workspace: item.workspaceId || 'personal', task: item.id })
                      }
                      id={'task-' + item.id}
                      icon={CheckSquare}
                      title={item.title}
                      secondary={taskHint(item, timeZone)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {enabled && <ReadStatus resource={upcoming} />}
        {plan && (
          <section aria-label={t('global-home.next-reminder')}>
            <a
              className="home-next"
              data-core-focus={'plan-' + plan.id}
              href={appHref(
                '/' +
                  query('notifications', {
                    workspace: plan.workspaceId || 'personal',
                    view: 'upcoming',
                    plan: plan.id,
                  }),
              )}
            >
              <Bell size={20} aria-hidden="true" />
              <span>
                <small>{t('global-home.next-reminder')}</small>
                <strong>{plan.schedule.title}</strong>
                <time dateTime={new Date(plan.scheduledAt).toISOString()}>
                  {timeLabel(plan.scheduledAt, timeZone)}
                </time>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </a>
          </section>
        )}
        <section aria-label={t('collaboration.workspace')}>
          <Heading
            title={t('collaboration.workspace')}
            href={appHref('/workspaces')}
            label={t('global-home.browse-all')}
          />
          <ReadStatus resource={workspaces} />
          {workspaces.data && !spaces.length && (
            <>
              <p className="home-empty">{t('global-home.there-is-no-active-space')}</p>
              <HomeLink
                href={appHref('/examples/object-comparison')}
                id="quote-example"
                icon={LayoutTemplate}
                title={t('global-home.try-quote-example')}
                secondary={t('global-home.try-quote-example-hint')}
              />
            </>
          )}
          {!!spaces.length && (
            <ul>
              {spaces.map((space) => (
                <li key={space.id}>
                  <HomeLink
                    href={appHref('/w/' + space.id)}
                    id={'workspace-' + space.id}
                    workspace={space}
                    title={space.title}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
        {enabled && <ReadStatus resource={inbox} />}
        {notice && (
          <section aria-label={t('global-home.newest-unread')}>
            <Heading title={t('global-home.newest-unread')} />
            <HomeLink
              href={
                '/' +
                query('notifications', {
                  workspace: notice.workspaceId || 'personal',
                  notice: notice.id,
                })
              }
              id={'notification-' + notice.id}
              icon={Bell}
              title={notice.title}
              secondary={timeLabel(notice.scheduledAt, timeZone)}
            />
          </section>
        )}
        {!galleryMode && <InstallHelp install={install} />}
      </main>
    </div>
  )
}
