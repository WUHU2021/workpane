import { LoadingPlaceholder } from '../loading-feedback.jsx'
import { MobilePanel } from '../mobile-ui.jsx'
import { appHref, appRequest } from '../browser-runtime.js'
import { localizeError, t, locale } from '../i18n.js'
import { FriendlyTime, ZoneField } from './time-ui.jsx'
import { useCallback, useEffect, useRef, useState } from 'react'

export const states = {
  open: t('experience-components.to-do'),
  in_progress: t('experience-components.in-progress'),
  waiting_user: t('experience-components.needs-my-decision'),
  waiting_external: t('experience-components.waiting-on-others'),
  deferred: t('experience-components.deferred'),
  completed: t('experience-components.completed'),
  cancelled: t('experience-components.canceled'),
}
export const priorities = {
  low: t('common.low'),
  normal: t('common.normal'),
  high: t('common.high'),
}
export const levels = {
  information: t('common.information'),
  normal: t('common.normal'),
  time_sensitive: t('common.time-sensitive'),
  alarm: t('common.alarm'),
}
export const closed = (task) => ['completed', 'cancelled'].includes(task?.state)
export const stamp = (value) =>
  value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' }) : ''
export const taskUrl = (id) => appHref('/tasks?task=' + id)
export const query = (route, fields) =>
  route + '?' + new URLSearchParams(Object.entries(fields).filter(([, v]) => v !== '' && v != null))
const resourceCache = new Map()
export async function request(path, payload, signal) {
  let response
  try {
    response = await appRequest('/api/browser/' + path, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: {
        'X-Workpane-UI': 'tasks',
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal,
    })
  } catch (error) {
    if (error.name !== 'TypeError') {
      throw error
    }
    const draft = ['tasks/create', 'tasks/update', 'tasks/comment', 'reminders/save'].includes(path)
    throw new Error(
      draft
        ? t('common.the-network-connection-is-broken-the-draft')
        : t('common.the-network-connection-is-broken-please-try'),
    )
  }
  const result = await response.json()
  if (!response.ok) {
    const error = new Error(
      localizeError(result.error) || t('common.something-went-wrong-try-again'),
    )
    error.status = response.status
    throw error
  }
  if (payload !== undefined) {
    resourceCache.clear()
  }
  return result
}
const loadBrowserResource = (path, signal) => request(path, undefined, signal)
export function useResource(path, poll = 0, retainKey, read = loadBrowserResource) {
  const [state, setState] = useState(() =>
    retainKey !== undefined && resourceCache.has(path)
      ? { path, data: resourceCache.get(path), retainKey, error: '' }
      : { data: null, error: '' },
  )
  const generation = useRef(0)
  const controller = useRef(null)
  const load = useCallback(async () => {
    if (!path) {
      return null
    }
    const call = ++generation.current
    controller.current?.abort()
    const abort = new AbortController()
    controller.current = abort
    try {
      const data = await read(path, abort.signal)
      if (call === generation.current) {
        if (retainKey !== undefined) {
          resourceCache.set(path, data)
          if (resourceCache.size > 24) {
            resourceCache.delete(resourceCache.keys().next().value)
          }
        }
        setState({ path, data, retainKey, error: '' })
      }
      return data
    } catch (error) {
      if (call === generation.current && error.name !== 'AbortError') {
        const denied = [401, 403].includes(error.status)
        if (denied) {
          resourceCache.delete(path)
        }
        setState((old) => ({
          ...(old.path === path && !denied ? old : { data: null }),
          path,
          error:
            navigator.onLine === false
              ? t('common.is-currently-offline-once-you-restore-the')
              : error.message,
        }))
      }
      return null
    } finally {
      if (controller.current === abort) {
        controller.current = null
      }
    }
  }, [path, retainKey, read])
  useEffect(() => {
    setState((old) =>
      retainKey !== undefined && resourceCache.has(path)
        ? { path, data: resourceCache.get(path), retainKey, error: '' }
        : retainKey !== undefined && old.retainKey === retainKey
          ? old
          : { path, data: null, retainKey, error: '' },
    )
    load()
    const online = () => load()
    window.addEventListener('online', online)
    const timer =
      poll &&
      setInterval(() => {
        if (!document.hidden && !controller.current) {
          load()
        }
      }, poll)
    return () => {
      generation.current++
      controller.current?.abort()
      clearInterval(timer)
      window.removeEventListener('online', online)
    }
  }, [load, poll])
  const usable = state.path === path || (retainKey !== undefined && state.retainKey === retainKey)
  return { ...(usable ? state : { data: null, error: '' }), pending: state.path !== path, load }
}
export function useSubmit() {
  const saved = useRef(null)
  const lock = useRef(false)
  const [state, setState] = useState({ busy: false, error: '', conflict: false })
  async function send(path, payload, after, idempotent = true) {
    if (lock.current) {
      return
    }
    lock.current = true
    const signature = JSON.stringify([path, payload])
    if (signature !== saved.current?.signature) {
      saved.current = { signature, requestId: crypto.randomUUID() }
    }
    setState({ busy: true, error: '', conflict: false })
    try {
      const result = await request(
        path,
        idempotent ? { ...payload, requestId: saved.current.requestId } : payload,
      )
      saved.current = null
      after?.(result)
    } catch (error) {
      setState({ busy: false, error: error.message, conflict: error.status === 409 })
    } finally {
      lock.current = false
      setState((current) => ({ ...current, busy: false }))
    }
  }
  return { ...state, send, clear: () => setState({ busy: false, error: '', conflict: false }) }
}
export function Options({ items }) {
  return Object.entries(items).map(([id, label]) => (
    <option key={id} value={id}>
      {label}
    </option>
  ))
}
export function WorkspaceOptions({ items, includeArchived = false }) {
  return items
    .filter((item) => includeArchived || item.status !== 'archived')
    .map((item) => (
      <option key={item.id} value={item.id}>
        {item.title}
        {item.status === 'archived' ? t('common.archived') : ''}
      </option>
    ))
}
export function ErrorLine({ error, retry }) {
  return (
    error && (
      <div className="task-error" role="alert">
        {error}
        {retry && (
          <button type="button" onClick={retry}>
            {t('common.reload')}
          </button>
        )}
      </div>
    )
  )
}
export function DetailPanel({ title, loadingLabel, onClose, variant, error, retry, children }) {
  let body = children
  if (!body) {
    body = error ? (
      <ErrorLine error={error} retry={retry} />
    ) : (
      <LoadingPlaceholder label={loadingLabel} shape="detail" immediate />
    )
  }
  return (
    <MobilePanel title={title} onClose={onClose} variant={variant} overlay>
      {body}
    </MobilePanel>
  )
}
export function LocalTime({ value, onChange, label, required }) {
  return (
    <fieldset className="task-time">
      <legend>{label}</legend>
      <FriendlyTime value={value} onChange={onChange} required={required} />
      <details>
        <summary>{t('common.change-timezone')}</summary>
        <ZoneField
          value={value.zone}
          onChange={(zone) => onChange({ ...value, zone, fold: undefined })}
        />
      </details>
    </fieldset>
  )
}
export function Pager({ offset, setOffset, hasMore }) {
  return (
    (offset > 0 || hasMore) && (
      <div className="task-row">
        <button disabled={!offset} onClick={() => setOffset(offset - 40)}>
          {t('file-pdf.previous-page')}
        </button>
        <button disabled={!hasMore} onClick={() => setOffset(offset + 40)}>
          {t('file-pdf.next-page')}
        </button>
      </div>
    )
  )
}
export async function registerWorker() {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) {
    return null
  }
  const registration = await navigator.serviceWorker.register('/push-sw.js', {
    updateViaCache: 'none',
  })
  const ready = registration.active ? registration : await navigator.serviceWorker.ready
  ready.active?.postMessage({
    type: 'workpane.notification.locale',
    fallbackTitle: t('workspace-activity.reminder'),
  })
  return ready
}
