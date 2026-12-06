import { LoadingPlaceholder } from './loading-feedback.jsx'
import { readPreference, writePreference } from './browser-runtime.js'
import { t } from './i18n.js'
import { useCallback, useEffect, useRef, useState } from 'react'

const sourceURL = (content, params = {}) =>
  '/api/content/' +
  content.id +
  '/source?' +
  new URLSearchParams({ revision: content.revisionId, ...params })
const wrapPreference = 'workpane.source.wrap'

export function SourceView({ content, api }) {
  const [path, setPath] = useState(content.entry)
  const [files, setFiles] = useState([])
  const [text, setText] = useState('')
  const [nextOffset, setNextOffset] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [wrap, setWrap] = useState(() => {
    try {
      return readPreference(wrapPreference) !== 'off'
    } catch {
      return true
    }
  })
  const request = useRef(null)
  const baseSourceUrl = sourceURL(content)

  const load = useCallback(
    async (file, offset) => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      setLoading(true)
      setError('')
      try {
        const data = await api(
          baseSourceUrl + '&' + new URLSearchParams({ path: file, offset }),
          null,
          controller.signal,
        )
        if (controller.signal.aborted) {
          return
        }
        setFiles(data.files)
        setText((previous) => (offset === 0 ? data.text : previous + data.text))
        setNextOffset(data.nextOffset)
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error.message)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    },
    [api, baseSourceUrl],
  )

  useEffect(() => {
    setText('')
    setNextOffset(null)
    load(path, 0)
    return () => request.current?.abort()
  }, [path, load])

  return (
    <div className="source-view">
      <div className="source-toolbar">
        {files.length > 1 ? (
          <label>
            {t('content-source.source-file')}{' '}
            <select
              aria-label={t('content-source.source-file')}
              value={path}
              onChange={(event) => setPath(event.target.value)}
            >
              {files.map((file) => (
                <option key={file.path} value={file.path}>
                  {file.path}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span title={path}>{path}</span>
        )}
        {loading && <LoadingPlaceholder label={t('content-source.reading')} shape="compact" />}
        <button
          type="button"
          className="button source-wrap"
          aria-pressed={wrap}
          onClick={() => {
            const next = !wrap
            setWrap(next)
            try {
              writePreference(wrapPreference, next ? 'on' : 'off')
            } catch {
              /* Storage can be disabled. */
            }
          }}
        >
          {t('content-source.automatic-line-break')}
        </button>
      </div>
      {text !== '' && (
        <pre
          className={wrap ? 'is-wrapped' : undefined}
          tabIndex={0}
          aria-label={t('content-source.source')}
        >
          <code>{text}</code>
        </pre>
      )}
      {!loading && !error && text === '' && (
        <p className="source-message">{t('content-source.the-file-is-empty')}</p>
      )}
      {error && (
        <p className="source-message" role="alert">
          {error}
          {nextOffset === null && (
            <button type="button" className="button" onClick={() => load(path, 0)}>
              {t('assets.try-again')}
            </button>
          )}
        </p>
      )}
      {nextOffset !== null && (
        <button
          type="button"
          className="button"
          disabled={loading}
          onClick={() => load(path, nextOffset)}
        >
          {t('content-source.continue-reading-source-code')}
        </button>
      )}
    </div>
  )
}

export async function copyContentBody(content, api, signal) {
  const result = api(
    '/api/content/' +
      content.id +
      '/copy?' +
      new URLSearchParams({
        revision: content.revisionId,
      }),
    null,
    signal,
  ).then((result) => result.text)
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      // Passing a promise lets Safari associate this write with the original button press.
      const value = result.then((text) => new Blob([text], { type: 'text/plain' }))
      value.catch(() => {})
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': value })])
      return null
    } catch {
      /* Use writeText or the selectable fallback. */
    }
  }
  const text = await result
  if (signal.aborted) {
    return null
  }
  try {
    await navigator.clipboard.writeText(text)
    return null
  } catch {
    return text
  }
}
