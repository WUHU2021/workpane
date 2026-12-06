import { LoadingPlaceholder } from '../loading-feedback.jsx'
import { galleryMode } from '../browser-runtime.js'
import { t } from '../i18n.js'
import { deviceZone } from './time-ui.jsx'
import { useState, useEffect } from 'react'
import { Bell, ChevronDown, Moon, Smartphone } from 'lucide-react'
import { ErrorLine, useResource, useSubmit, request, stamp } from './common.jsx'
import { ZoneField, wallTime } from './time-ui.jsx'
export default function PushSettings({ worker, workerError }) {
  const settings = useResource('task-settings')
  const [quiet, setQuiet] = useState(null)
  const [deviceId, setDevice] = useState(() => {
    try {
      return galleryMode ? null : localStorage.getItem('workpane.push.device')
    } catch {
      return null
    }
  })
  const [pushMsg, setPushMsg] = useState('')
  const [pushError, setPushError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = useSubmit()
  const key = settings.data?.publicKey
  const [permission, setPermission] = useState(
    () => window.Notification?.permission || 'unavailable',
  )
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone =
    matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  const deviceReason = !window.isSecureContext
    ? t('push-settings.need-to-open-workpane-through-https')
    : ios && !standalone
      ? t('push-settings.please-select-add-to-main-screen-in')
      : !('serviceWorker' in navigator)
        ? t('push-settings.the-current-browser-does-not-support-service')
        : !('Notification' in window) || !('PushManager' in window)
          ? t('push-settings.web-push-is-not-available-in-the')
          : permission === 'denied'
            ? t('push-settings.notification-permissions-are-denied-please-go-to')
            : workerError
              ? t('push-settings.couldn-t-start-the-background-service-reload')
              : !worker
                ? t('push-settings.backstage-components-are-being-prepared-if-you')
                : !key
                  ? t('push-settings.this-example-has-not-yet-been-activated')
                  : ''
  const reason = galleryMode ? t('gallery.no-device-push') : deviceReason
  const compatible = !reason && worker?.pushManager
  useEffect(() => {
    const sync = () => setPermission(window.Notification?.permission || 'unavailable')
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [])
  const active = settings.data?.devices.some((device) => device.id === deviceId)
  function cacheDevice(id) {
    setDevice(id)
    try {
      if (id) {
        localStorage.setItem('workpane.push.device', id)
      } else {
        localStorage.removeItem('workpane.push.device')
      }
    } catch {}
  }
  function enable() {
    if (!compatible || !key || busy) {
      return
    }
    setBusy(true)
    setPushError('')
    try {
      const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (ch) =>
        ch.charCodeAt(0),
      )
      // Subscribe directly in the input event so WebKit can ask for permission.
      worker.pushManager
        .subscribe({ userVisibleOnly: true, applicationServerKey: bytes })
        .then(async (subscription) => {
          const { endpoint, keys } = subscription.toJSON()
          const result = await request('push/register', { endpoint, keys })
          setPermission(window.Notification?.permission || 'unavailable')
          cacheDevice(result.id)
          setPushMsg(t('push-settings.the-device-is-registered'))
          settings.load()
        })
        .catch((error) =>
          setPushError(
            error.name === 'NotAllowedError'
              ? t('push-settings.notification-permissions-are-not-granted-iphone-ipad')
              : error.message,
          ),
        )
        .finally(() => setBusy(false))
    } catch (error) {
      setPushError(error.message)
      setBusy(false)
    }
  }
  async function revoke(id) {
    setBusy(true)
    setPushError('')
    try {
      await request('push/revoke', { id })
      if (id === deviceId) {
        cacheDevice(null)
        const subscription = await worker?.pushManager.getSubscription()
        await subscription?.unsubscribe()
      }
      setPushMsg(t('push-settings.equipment-has-been-withdrawn'))
    } catch (error) {
      setPushError(error.message)
    } finally {
      setBusy(false)
      settings.load()
    }
  }
  const defaults = settings.data && {
    ...settings.data.preferences,
    zone: settings.data.preferencesSaved ? settings.data.preferences.zone : deviceZone(),
  }
  const values = quiet ?? defaults
  function set(field, value) {
    setQuiet((old) => ({ ...(old ?? defaults), [field]: value }))
  }
  return (
    <section className="task-settings">
      <ErrorLine error={settings.error} retry={settings.load} />
      {!settings.data && !settings.error && (
        <LoadingPlaceholder label={t('settings.loading-notifications')} shape="list" />
      )}

      {settings.data && (
        <div className="task-form ux-settings-list">
          <details className="ux-setting">
            <summary>
              <Bell size={20} />
              <span>{t('push-settings.equipment-notification')}</span>
              <small>{active ? t('push-settings.enabled') : t('push-settings.unopened')}</small>
              <ChevronDown size={15} />
            </summary>
            <div className="task-form">
              {!key ? (
                <p>{t('push-settings.the-equipment-at-this-access-point-is')}</p>
              ) : (
                <button disabled={!compatible || busy} onClick={enable}>
                  {active
                    ? t('push-settings.reconnect-this-device')
                    : t('push-settings.enable-this-device')}
                </button>
              )}
              {reason && (
                <p role="status" className="task-meta">
                  {reason}
                </p>
              )}
              <p className="task-meta">
                {t('push-settings.permission')}
                {
                  {
                    granted: t('push-settings.allowed'),
                    denied: t('push-settings.rejected'),
                    default: t('push-settings.not-asked-yet'),
                    unavailable: t('push-settings.current-environment-not-available'),
                  }[permission]
                }{' '}
                · {standalone ? t('push-settings.main-screen-app') : t('collaboration.browser')} ·{' '}
                {active
                  ? t('push-settings.this-device-is-registered')
                  : t('push-settings.this-device-is-not-registered')}
              </p>
              {active && compatible && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (!confirm(t('push-settings.send-a-regular-level-test-alert-to'))) {
                      return
                    }
                    setBusy(true)
                    request('reminders/save', {
                      requestId: crypto.randomUUID(),
                      taskId: null,
                      schedule: {
                        title: t('push-settings.device-test-alarm'),
                        when: wallTime(1),
                        level: 'normal',
                      },
                    })
                      .then(() =>
                        setPushMsg(t('push-settings.a-test-reminder-has-been-scheduled-for')),
                      )
                      .catch((e) => setPushError(e.message))
                      .finally(() => setBusy(false))
                  }}
                >
                  {t('push-settings.send-device-test-alarm')}
                </button>
              )}
            </div>
          </details>
          <details className="ux-setting">
            <summary>
              <Smartphone size={20} />
              <span>{t('push-settings.connected-device')}</span>
              <small>{settings.data.devices.length}</small>
              <ChevronDown size={15} />
            </summary>
            <div className="task-form">
              {!settings.data.devices.length && (
                <p className="task-meta">
                  {t('push-settings.no-notification-has-yet-been-sent-for')}
                </p>
              )}
              {!!settings.data.devices.length && (
                <ul className="task-comments">
                  {settings.data.devices.map((item) => (
                    <li key={item.id} className="task-row task-between">
                      <span>
                        {deviceId === item.id
                          ? t('push-settings.this-device')
                          : t('push-settings.equipment') + item.id.slice(0, 6)}{' '}
                        · {stamp(item.createdAt)}
                      </span>
                      <button disabled={busy} onClick={() => revoke(item.id)}>
                        {t('push-settings.undo-device')}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>
          <ErrorLine error={pushError} />
          {pushMsg && <p role="status">{pushMsg}</p>}
          <details className="ux-setting">
            <summary>
              <Moon size={20} />
              <span>{t('push-settings.don-t-disturb-me')}</span>
              <small>
                {values.quietStart ? values.quietStart + '–' + values.quietEnd : t('assets.close')}
              </small>
              <ChevronDown size={15} />
            </summary>
            <form
              className="task-form"
              onSubmit={(e) => {
                e.preventDefault()
                submit.send(
                  'task-settings',
                  values,
                  () => {
                    setQuiet(null)
                    setPushMsg(t('push-settings.undisturbed-settings-saved'))
                    settings.load()
                  },
                  false,
                )
              }}
            >
              <p className="task-meta">{t('push-settings.the-end-date-is-earlier-than-the')}</p>
              <div className="task-fields">
                <label>
                  {t('push-settings.action')}
                  <input
                    type="time"
                    value={values.quietStart || ''}
                    onChange={(e) => set('quietStart', e.target.value || null)}
                  />
                </label>
                <label>
                  {t('push-settings.end')}
                  <input
                    type="time"
                    value={values.quietEnd || ''}
                    onChange={(e) => set('quietEnd', e.target.value || null)}
                  />
                </label>
                <ZoneField value={values.zone} onChange={(value) => set('zone', value)} />
              </div>
              <button
                type="button"
                onClick={() => setQuiet({ zone: values.zone, quietStart: null, quietEnd: null })}
              >
                {t('push-settings.clear-time-period')}
              </button>
              <button className="task-primary" disabled={submit.busy}>
                {t('push-settings.save-disturbing-settings')}
              </button>
              <ErrorLine error={submit.error} />
            </form>
          </details>
        </div>
      )}
    </section>
  )
}
