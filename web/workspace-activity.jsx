import { t } from './i18n.js'
import { useEffect, useState } from 'react'
import { Activity } from 'lucide-react'
import { MobilePanel } from './mobile-ui.jsx'

const kinds = {
  workspace: t('collaboration.workspace'),
  folder: t('explorer.folder'),
  content: t('main.content'),
  asset: t('workspace-activity.annex'),
  state: t('collaboration.shared-status'),
  context: t('workspace-activity.context'),
  annotation: t('image-annotations.comment'),
  task: t('mobile-ui.tasks'),
  reminder: t('workspace-activity.reminder'),
  notification: t('mobile-ui.notifications'),
}
const labels = {
  create: t('explorer.create'),
  publish: t('workspace-activity.release-revisions'),
  update: t('workspace-activity.update'),
  delete: t('experience-components.delete'),
  cancel: t('explorer.cancel'),
  comment: t('image-annotations.remarks'),
  reply: t('collaboration.reply'),
  resolve: t('inline-review.solve'),
  reopen: t('inline-review.reopen'),
  materialize: t('workspace-activity.generate'),
  open: t('workspace-activity.open'),
  acknowledge: t('explorer.confirm'),
  move_out: t('workspace-activity.remove'),
}
export function WorkspaceActivity({ workspaceId, api, onClose, onContent }) {
  const [events, setEvents] = useState([])
  const [filter, setFilter] = useState('')
  const [objectId, setObjectId] = useState('')
  const [cursor, setCursor] = useState(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setBusy(true)
    setError('')
    api(
      '/api/stage2/browser/activity',
      {
        workspaceId,
        input: {
          ...(filter ? { type: filter } : {}),
          ...(objectId ? { objectId } : {}),
          ...(cursor ? { offset: cursor } : {}),
        },
      },
      controller.signal,
    )
      .then((result) => {
        setEvents(result.events)
        setMore(result.nextOffset)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(error.message)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBusy(false)
        }
      })
    return () => controller.abort()
  }, [api, workspaceId, filter, objectId, cursor])
  return (
    <MobilePanel
      title={t('main.workspace-activity')}
      onClose={onClose}
      overlay
      variant="mobile-modal task-panel"
    >
      <div className="task-form">
        <label>
          {t('workspace-activity.object-type')}
          <select
            value={filter}
            onChange={(e) => {
              setCursor(null)
              setFilter(e.target.value)
            }}
          >
            <option value="">{t('workspace-activity.all-types')}</option>
            {Object.entries(kinds).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
        {objectId && (
          <button
            onClick={() => {
              setObjectId('')
              setCursor(null)
            }}
          >
            {t('workspace-activity.clear-object-filter')}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        <ol className="task-comments" aria-busy={busy}>
          {events.map((event) => (
            <li key={event.eventId}>
              <strong>
                {kinds[event.type]} · {labels[event.operation] ?? event.operation}
              </strong>{' '}
              <small>{new Date(event.at).toLocaleString()}</small>
              <div className="task-row">
                {event.type === 'content' && (
                  <button onClick={() => onContent(event.objectId, event.revision)}>
                    {t('workspace-activity.view-revisions')}
                  </button>
                )}
                {event.type === 'task' && event.operation !== 'move_out' && (
                  <a href={'/tasks?workspace=' + workspaceId + '&task=' + event.objectId}>
                    {t('global-home.view-tasks')}
                  </a>
                )}
                {!objectId && (
                  <button
                    onClick={() => {
                      setObjectId(event.objectId)
                      setCursor(null)
                    }}
                  >
                    {t('workspace-activity.this-object')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
        {!busy && !error && !events.length && (
          <p>
            <Activity size={16} /> {t('workspace-activity.no-record-at-this-time')}
          </p>
        )}
        {cursor && (
          <button onClick={() => setCursor(null)}>
            {t('workspace-activity.go-back-to-page-one')}
          </button>
        )}
        {more && (
          <button disabled={busy} onClick={() => setCursor(more)}>
            {t('file-pdf.next-page')}
          </button>
        )}
      </div>
    </MobilePanel>
  )
}
