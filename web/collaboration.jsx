import { LoadingPlaceholder } from './loading-feedback.jsx'
import { t } from './i18n.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DictationField } from './dictation.jsx'

export function referenceFor(data) {
  return { workspaceId: data.workspaceId, contentId: data.id, revisionId: data.revisionId }
}

export function useDisplaySession(api, workspaceId, views, apply) {
  const current = useRef(null)
  const session = useRef(null)
  const inFlight = useRef(null)
  const acknowledged = useRef(null)
  const [clientId, setClientId] = useState(null)
  current.current = { workspaceId, views, apply }

  const exchange = useCallback(async () => {
    if (!current.current.workspaceId || document.hidden) {
      return
    }
    if (!session.current) {
      session.current = await api('/api/session', {})
      setClientId(session.current.clientId)
    }
    const target = current.current
    const { command } = await api('/api/session/poll', {
      ...session.current,
      workspaceId: target.workspaceId,
      views: target.views,
      acknowledged: acknowledged.current ?? undefined,
    })
    if (
      command &&
      command.id !== acknowledged.current &&
      command.expiresAt > Date.now() &&
      !document.hidden &&
      current.current.workspaceId === command.reference.workspaceId &&
      current.current.views.some((view) => view.pane === command.pane)
    ) {
      acknowledged.current = command.id
      current.current.apply(command)
    }
  }, [api])

  const poll = useCallback(() => {
    if (!inFlight.current) {
      inFlight.current = exchange()
        .catch((error) => {
          if (error.status === 404) {
            session.current = null
            setClientId(null)
          }
        })
        .finally(() => {
          inFlight.current = null
        })
    }
    return inFlight.current
  }, [exchange])

  const viewKey = JSON.stringify(views)
  useEffect(() => {
    poll()
    const interval = setInterval(poll, 2400)
    document.addEventListener('visibilitychange', poll)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [workspaceId, viewKey, poll])

  async function saveSelection(pane, reference, selection) {
    if (inFlight.current) {
      await inFlight.current
    }
    await poll()
    if (!session.current) {
      throw new Error(t('collaboration.workstation-connection-not-ready'))
    }
    return api('/api/selection', { ...session.current, pane, reference, selection })
  }
  return { clientId, saveSelection }
}

export function ContextDialog({
  dialog,
  isOpen,
  close,
  workspaceId,
  contentId,
  clientId,
  api,
  openReference,
}) {
  const [workspace, setWorkspace] = useState(null)
  const [content, setContent] = useState(null)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [reply, setReply] = useState(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const pending = useRef(null)

  useEffect(() => {
    if (!isOpen || !workspaceId) {
      return
    }
    const controller = new AbortController()
    setWorkspace(null)
    setContent(null)
    setMessages([])
    setDraft('')
    setReply(null)
    setError('')
    pending.current = null
    let loading = false
    const params = new URLSearchParams({ workspaceId })
    async function refresh() {
      if (loading || document.hidden) {
        return
      }
      loading = true
      try {
        const [context, app, inbox] = await Promise.all([
          api('/api/context?' + params, null, controller.signal),
          contentId
            ? api(
                '/api/context?' + new URLSearchParams({ workspaceId, contentId }),
                null,
                controller.signal,
              )
            : null,
          api('/api/messages?' + params, null, controller.signal),
        ])
        if (!controller.signal.aborted) {
          setWorkspace(context)
          setContent(app)
          setMessages(inbox.messages)
        }
      } catch (error) {
        if (error.name !== 'AbortError') {
          setError(error.message)
        }
      } finally {
        loading = false
      }
    }
    refresh()
    const timer = setInterval(refresh, 3500)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [api, isOpen, workspaceId, contentId])

  async function send(event) {
    event.preventDefault()
    if (!draft.trim() || sending) {
      return
    }
    setSending(true)
    if (pending.current?.summary !== draft.trim() || pending.current?.replyTo !== reply?.id) {
      pending.current = {
        workspaceId,
        sender: t('collaboration.browser'),
        summary: draft.trim(),
        replyTo: reply?.id,
        dedupeId: crypto.randomUUID(),
      }
    }
    try {
      const created = await api('/api/messages', pending.current)
      setMessages((previous) =>
        [created, ...previous.filter((message) => message.id !== created.id)].slice(0, 15),
      )
      setDraft('')
      setReply(null)
      setError('')
      pending.current = null
    } catch (error) {
      setError(error.message)
    } finally {
      setSending(false)
    }
  }

  const activeSelections = workspace?.selections.filter((item) => item.active) ?? []
  return (
    <dialog ref={dialog} className="context-dialog" onClose={close}>
      <div className="context-heading">
        <h2>{t('collaboration.workspace-context')}</h2>
        <button className="button" onClick={() => dialog.current.close()}>
          {t('assets.close')}
        </button>
      </div>
      <div className="context-body">
        {error && <p role="alert">{error}</p>}
        <section>
          <h3>{t('collaboration.current-workstation')}</h3>
          {clientId ? (
            <p>
              <code title={t('collaboration.to-specify-a-presentation-target')}>{clientId}</code>
            </p>
          ) : (
            <LoadingPlaceholder label={t('collaboration.connecting')} shape="compact" />
          )}
          {activeSelections.length > 0 && (
            <ul className="context-list">
              {activeSelections.map((item) => (
                <li key={item.clientId + item.pane}>
                  <button
                    className="context-reference"
                    onClick={() => openReference(item.reference)}
                  >
                    {item.selection.kind === 'text' ? item.selection.quote : item.selection.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h3>{t('collaboration.shared-status')}</h3>
          {!workspace ? (
            <LoadingPlaceholder label={t('collaboration.loading')} />
          ) : !workspace.keys.length && !content?.keys.length ? (
            <p>{t('collaboration.there-is-currently-no-shared-status-saved')}</p>
          ) : (
            <ul className="context-list">
              {[
                ...workspace.keys.map((value) => ({
                  ...value,
                  scope: t('collaboration.workspace'),
                })),
                ...(content?.keys ?? []).map((value) => ({
                  ...value,
                  scope: t('collaboration.current-content'),
                })),
              ].map((value) => (
                <li key={value.scope + value.key}>
                  <code>{value.key}</code>{' '}
                  <small>
                    {value.scope} · v{value.version}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h3>{t('collaboration.collaboration-messages')}</h3>
          <form className="message-form" onSubmit={send}>
            {reply && (
              <div>
                <span>
                  {t('collaboration.reply')} {reply.sender}
                </span>{' '}
                <button className="button" type="button" onClick={() => setReply(null)}>
                  {t('collaboration.cancel-reply')}
                </button>
              </div>
            )}
            <DictationField
              multiline
              key={workspaceId}
              aria-label={t('collaboration.message')}
              placeholder={t('collaboration.leave-a-message-for-the-workspace')}
              required
              maxLength={1600}
              value={draft}
              onValueChange={setDraft}
            />
            <button className="button primary" disabled={sending || !draft.trim()}>
              {t('collaboration.publishe-to-workspace')}
            </button>
          </form>
          <ul className="context-list message-list">
            {messages.map((message) => (
              <li key={message.id}>
                <strong>{message.sender}</strong>
                <p>{message.summary}</p>
                {message.refs
                  .filter((ref) => ref.workspaceId === workspaceId)
                  .map((ref) => (
                    <button
                      type="button"
                      key={ref.revisionId}
                      className="context-reference"
                      onClick={() => openReference(ref)}
                    >
                      {t('collaboration.open-reference')}
                    </button>
                  ))}
                <button type="button" className="button reply" onClick={() => setReply(message)}>
                  {t('collaboration.reply')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </dialog>
  )
}
