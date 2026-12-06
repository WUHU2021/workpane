import { appHref, appLocation } from '../browser-runtime.js'
import { t } from '../i18n.js'
import { MobilePanel, ShellBar } from '../mobile-ui.jsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { query, request } from './common.jsx'
import { useDeviceZone } from './time-ui.jsx'
import Notifications from './notifications.jsx'
import Tasks from './tasks.jsx'
import { WorkspaceScopePicker } from './scope-picker.jsx'
import './tasks.css'
import './experience.css'

export default function TaskPortal() {
  const [params, setParams] = useState(() => new URLSearchParams(appLocation().search))
  const [workspaces, setWorkspaces] = useState([])
  const [workspaceError, setWorkspaceError] = useState('')
  const [scopeOpen, setScopeOpen] = useState(false)
  const [workspacesLoading, setWorkspacesLoading] = useState(true)
  const notifications = appLocation().pathname === '/notifications'
  const continuation = useRef(null)
  const linked = notifications && params.get('task') === continuation.current?.id
  function publishNavigation(path, state = null) {
    history.pushState(state, '', appHref(path))
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
  function openLinked(event, id) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return
    }
    event.preventDefault()
    continuation.current = {
      id,
      path: appLocation().pathname + appLocation().search,
      params,
      scroll: window.scrollY,
    }
    publishNavigation(query('/notifications', { task: id }), { workpaneTask: id })
    window.scrollTo(0, 0)
  }
  function returnToTask() {
    publishNavigation(continuation.current.path)
  }
  useLayoutEffect(() => {
    const saved = continuation.current
    if (!notifications && saved && params.get('task') === saved.id) {
      window.scrollTo(0, saved.scroll)
      document.querySelector('.ux-task-detail .ux-detail-actions a')?.focus({ preventScroll: true })
    }
    if (!notifications) {
      continuation.current = null
    }
  }, [notifications, params])
  const notice = params.get('notice')
  const timeZone = useDeviceZone()
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const all = []
      for (let offset = 0; ; offset += 40) {
        const { items, hasMore } = await request(
          query('task-workspaces', { offset }),
          undefined,
          controller.signal,
        )
        all.push(...items)
        if (!hasMore || offset >= 100_000) {
          break
        }
      }
      setWorkspaces(all)
    }
    load()
      .catch((error) => {
        if (!controller.signal.aborted) {
          setWorkspaceError(error.message)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setWorkspacesLoading(false)
        }
      })
    const update = () => setParams(new URLSearchParams(appLocation().search))
    window.addEventListener('popstate', update)
    return () => {
      controller.abort()
      window.removeEventListener('popstate', update)
    }
  }, [])
  useEffect(() => {
    if (!notice) {
      return
    }
    const mark = () =>
      request('notifications/receipt', { id: notice, event: 'opened' }).catch(() => {})
    mark()
    function receive(event) {
      if (
        event.source === navigator.serviceWorker.controller &&
        event.data?.type === 'workpane.notification.open' &&
        event.data?.path === appLocation().pathname + appLocation().search
      ) {
        mark()
      }
    }
    navigator.serviceWorker?.addEventListener('message', receive)
    window.addEventListener('online', mark)
    return () => {
      navigator.serviceWorker?.removeEventListener('message', receive)
      window.removeEventListener('online', mark)
    }
  }, [notice])
  function update(changes) {
    const next = new URLSearchParams(appLocation().search)
    for (const [key, value] of Object.entries(changes)) {
      if (value) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
    }
    history.pushState(null, '', appHref(appLocation().pathname + (next.size ? '?' + next : '')))
    setParams(next)
  }
  const scope = params.get('workspace') || ''
  const workspace = workspaces.find((item) => item.id === scope)
  const counts = useTaskCounts()
  function choose(id) {
    update({ workspace: id || null, task: null, notice: null, plan: null })
    setScopeOpen(false)
  }
  const scopeTitle = t(
    notifications ? 'portal.scope-of-notification' : 'portal.scope-of-the-mandate',
  )
  const picker = (
    <WorkspaceScopePicker
      workspaces={workspaces}
      scope={scope}
      onChoose={choose}
      allLabel={t(notifications ? 'portal.all-notification-space' : 'portal.all-task-workspaces')}
      counts={notifications ? null : counts}
      pending={workspacesLoading}
      error={workspaceError}
    />
  )

  return (
    <div className="task-portal craft-theme workbench density-normal">
      <ShellBar
        workspace={workspace?.id}
        scope={scope}
        current={notifications ? 'notifications' : 'tasks'}
      />
      <div className="task-layout">
        <aside className="task-scope-sidebar" aria-label={scopeTitle}>
          <h2 className="ux-sidebar-label">{t('collaboration.workspace')}</h2>
          {!scopeOpen && picker}
        </aside>
        <main className="task-content">
          {notifications && (
            <Notifications
              workspaces={workspaces}
              returnToTask={linked ? returnToTask : null}
              setParams={update}
              timeZone={timeZone}
              params={params}
              workspace={workspace}
              onScope={() => setScopeOpen(true)}
            />
          )}
          {(!notifications || linked) && (
            <div className="task-view-container" hidden={notifications}>
              <Tasks
                active={!notifications}
                openLinked={openLinked}
                timeZone={timeZone}
                workspaces={workspaces}
                params={linked ? continuation.current.params : params}
                setParams={update}
                onScope={() => setScopeOpen(true)}
              />
            </div>
          )}
        </main>
      </div>
      {scopeOpen && (
        <MobilePanel
          title={scopeTitle}
          onClose={() => setScopeOpen(false)}
          variant="mobile-modal task-panel"
          overlay
        >
          {picker}
        </MobilePanel>
      )}
    </div>
  )
}
function useTaskCounts() {
  const [counts, setCounts] = useState({})
  useEffect(() => {
    const load = () =>
      request('task-scope-counts')
        .then(setCounts)
        .catch(() => {})
    load()
    const timer = setInterval(() => {
      if (!document.hidden) {
        load()
      }
    }, 10000)
    return () => clearInterval(timer)
  }, [])
  return counts
}
