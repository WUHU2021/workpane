import { t, locale } from './i18n.js'
import { useEffect, useRef, useState } from 'react'
import { Crosshair, List, Scan, X } from 'lucide-react'
import { referenceFor } from './collaboration.jsx'
import { DictationField } from './dictation.jsx'

const clamp = (value) => Math.min(1, Math.max(0, value))
const percent = (value) => value * 100 + '%'
const regionName = (kind) =>
  kind === 'point' ? t('image-annotations.point-notes') : t('image-annotations.area-comment')

function position(event, canvas) {
  const bounds = canvas.getBoundingClientRect()
  return {
    x: clamp((event.clientX - bounds.left) / bounds.width),
    y: clamp((event.clientY - bounds.top) / bounds.height),
  }
}
function rectangle(start, end) {
  return {
    kind: 'rectangle',
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  }
}
function markerStyle(region) {
  const style = { left: percent(region.x), top: percent(region.y) }
  if (region.kind === 'rectangle') {
    style.width = percent(region.width)
    style.height = percent(region.height)
  }
  return style
}

export function ImageAnnotations({ content, api }) {
  const [image, setImage] = useState(null)
  const [space, setSpace] = useState(null)
  const [mode, setMode] = useState(null)
  const [cursor, setCursor] = useState(null)
  const [regionPreview, setRegionPreview] = useState(null)
  const [annotations, setAnnotations] = useState([])
  const [next, setNext] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [imageError, setImageError] = useState(false)
  const [instruction, setInstruction] = useState('')
  const [dialogMode, setDialogMode] = useState(null)
  const [draft, setDraft] = useState(null)
  const [note, setNote] = useState('')
  const [selected, setSelected] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [paging, setPaging] = useState(false)
  const viewport = useRef(null)
  const canvas = useRef(null)
  const modal = useRef(null)
  const input = useRef(null)
  const drag = useRef(null)
  const keyboardAnchor = useRef(null)
  const pendingSave = useRef(null)
  const reference = referenceFor(content)

  function listURL(before) {
    return '/api/annotations?' + new URLSearchParams(before ? { ...reference, before } : reference)
  }

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSpace({ width, height })
    })
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])
  const annotationPageUrl = listURL()
  useEffect(() => {
    const controller = new AbortController()
    api(annotationPageUrl, null, controller.signal)
      .then((result) => {
        setAnnotations((previous) => [
          ...new Map([...result.annotations, ...previous].map((row) => [row.id, row])).values(),
        ])
        setNext(result.next)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setLoadError(error.message)
        }
      })
    return () => controller.abort()
  }, [api, annotationPageUrl])
  useEffect(() => {
    if (dialogMode && !modal.current.open) {
      modal.current.showModal()
      if (dialogMode === 'compose') {
        input.current.focus()
      }
    }
  }, [dialogMode])
  useEffect(() => {
    if (mode && !dialogMode) {
      canvas.current?.focus()
    }
  }, [mode, dialogMode])

  const scale =
    image && space && Math.min(space.width / image.width, space.height / image.height, 1)
  const size = scale > 0 ? { width: image.width * scale, height: image.height * scale } : null

  function activate(kind) {
    const target = mode === kind ? null : kind
    drag.current = null
    keyboardAnchor.current = null
    setMode(target)
    setCursor(null)
    setRegionPreview(null)
    setInstruction(
      target === 'point'
        ? t('image-annotations.light-it-on-the-picture')
        : target === 'rectangle'
          ? t('image-annotations.drag-a-box-out-of-the-picture')
          : '',
    )
  }
  function startNote(region) {
    drag.current = null
    keyboardAnchor.current = null
    setRegionPreview(null)
    setCursor(null)
    setInstruction('')
    setMode(null)
    setDraft(region)
    setNote('')
    setSaveError('')
    pendingSave.current = null
    setDialogMode('compose')
  }

  function pointerDown(event) {
    if (!mode || !size || event.button !== 0 || drag.current) {
      return
    }
    event.preventDefault()
    keyboardAnchor.current = null
    setCursor(null)
    const start = position(event, canvas.current)
    drag.current = { id: event.pointerId, start }
    canvas.current.setPointerCapture(event.pointerId)
  }
  function pointerMove(event) {
    if (drag.current?.id !== event.pointerId || mode !== 'rectangle') {
      return
    }
    setRegionPreview(rectangle(drag.current.start, position(event, canvas.current)))
  }
  function resetDrag(event) {
    if (drag.current?.id !== event.pointerId) {
      return
    }
    drag.current = null
    setRegionPreview(null)
  }
  function pointerUp(event) {
    if (drag.current?.id !== event.pointerId) {
      return
    }
    const { start } = drag.current
    resetDrag(event)
    const end = position(event, canvas.current)
    if (mode === 'point') {
      if (Math.hypot((end.x - start.x) * size.width, (end.y - start.y) * size.height) <= 16) {
        startNote({ kind: 'point', ...end })
      }
      return
    }
    if (mode === 'rectangle') {
      const region = rectangle(start, end)
      if (region.width * size.width >= 6 && region.height * size.height >= 6) {
        startNote(region)
      } else {
        setInstruction(t('image-annotations.please-drag-out-a-bigger-box'))
      }
    }
  }

  function keyboard(event) {
    if (!mode || !size) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      activate(mode)
      return
    }
    const point = cursor ?? { x: 0.5, y: 0.5 }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ]
    if (delta) {
      event.preventDefault()
      const step = event.shiftKey ? 0.08 : 0.02
      const nextPoint = { x: clamp(point.x + step * delta[0]), y: clamp(point.y + step * delta[1]) }
      setCursor(nextPoint)
      if (keyboardAnchor.current) {
        setRegionPreview(rectangle(keyboardAnchor.current, nextPoint))
      }
      return
    }
    if (event.key !== 'Enter' && event.key !== ' ') {
      return
    }
    event.preventDefault()
    if (mode === 'point') {
      startNote({ kind: 'point', ...point })
    } else if (!keyboardAnchor.current) {
      keyboardAnchor.current = point
      setCursor(point)
      setInstruction(t('image-annotations.move-it-to-the-diagonal-and-then'))
    } else {
      const region = rectangle(keyboardAnchor.current, point)
      if (region.width > 0 && region.height > 0) {
        startNote(region)
      }
    }
  }

  async function save(event) {
    event.preventDefault()
    if (!draft || !note.trim() || saving) {
      return
    }
    setSaving(true)
    setSaveError('')
    if (pendingSave.current?.note !== note.trim()) {
      pendingSave.current = { note: note.trim(), requestId: crypto.randomUUID() }
    }
    try {
      const annotation = await api('/api/annotations', {
        reference,
        region: draft,
        ...pendingSave.current,
      })
      setAnnotations((previous) => [
        annotation,
        ...previous.filter((row) => row.id !== annotation.id),
      ])
      setSelected(annotation.id)
      setInstruction(t('image-annotations.annotation-saved'))
      modal.current.close()
    } catch (error) {
      setSaveError(error.message)
    } finally {
      setSaving(false)
    }
  }

  async function more() {
    if (paging || !next) {
      return
    }
    setPaging(true)
    setLoadError('')
    try {
      const page = await api(listURL(next))
      setAnnotations((previous) => [
        ...new Map([...previous, ...page.annotations].map((row) => [row.id, row])).values(),
      ])
      setNext(page.next)
    } catch (error) {
      setLoadError(error.message)
    } finally {
      setPaging(false)
    }
  }
  function openNotes(id) {
    setSelected(id)
    setDialogMode('notes')
  }

  return (
    <div className="image-review">
      <div
        className="image-review-toolbar"
        aria-label={t('image-annotations.picture-annotated-tool')}
      >
        <button
          type="button"
          className="button"
          disabled={!size}
          aria-pressed={mode === 'point'}
          onClick={() => activate('point')}
        >
          <Crosshair size={16} aria-hidden="true" />
          {t('image-annotations.click')}{' '}
        </button>
        <button
          type="button"
          className="button"
          disabled={!size}
          aria-pressed={mode === 'rectangle'}
          onClick={() => activate('rectangle')}
        >
          <Scan size={16} aria-hidden="true" />
          {t('image-annotations.box')}{' '}
        </button>
        <button
          type="button"
          className="button notes-button"
          aria-label={t('image-annotations.view-notes')}
          onClick={() => openNotes(null)}
        >
          <List size={16} aria-hidden="true" />
          <span>
            {annotations.length
              ? t('image-annotations.0-1-notes', annotations.length, next ? '+' : '')
              : t('image-annotations.comment')}
          </span>
        </button>
      </div>
      <div className="image-review-stage" ref={viewport}>
        {imageError && <p role="alert">{t('image-annotations.couldn-t-load-the-image')}</p>}
        <div
          ref={canvas}
          className={'image-review-canvas' + (mode ? ' marking' : '')}
          style={size ?? { width: 0, height: 0 }}
          tabIndex={mode ? 0 : undefined}
          aria-label={t('image-annotations.annotated-canvas-of-pictures')}
          role={mode ? 'group' : undefined}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={resetDrag}
          onLostPointerCapture={resetDrag}
          onKeyDown={keyboard}
        >
          <img
            src={content.preview}
            alt={content.title}
            draggable="false"
            onError={() => setImageError(true)}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget
              if (naturalWidth && naturalHeight) {
                setImage({ width: naturalWidth, height: naturalHeight })
              }
            }}
          />
          {size &&
            annotations.map((annotation) => (
              <button
                key={annotation.id}
                type="button"
                className={'image-mark ' + annotation.region.kind}
                aria-label={
                  regionName(annotation.region.kind) + ' · ' + annotation.note.slice(0, 70)
                }
                tabIndex={mode ? -1 : 0}
                disabled={Boolean(mode)}
                style={markerStyle(annotation.region)}
                onClick={() => openNotes(annotation.id)}
              />
            ))}
          {draft && dialogMode === 'compose' && (
            <span
              className={'image-mark draft ' + draft.kind}
              aria-hidden="true"
              style={markerStyle(draft)}
            />
          )}
          {regionPreview && (
            <span
              className="image-mark draft rectangle"
              aria-hidden="true"
              style={markerStyle(regionPreview)}
            />
          )}
          {cursor && (
            <span
              className="image-keyboard-cursor"
              aria-hidden="true"
              style={markerStyle(cursor)}
            />
          )}
        </div>
      </div>
      {instruction && (
        <p className="image-review-instruction" role="status">
          {instruction}
        </p>
      )}
      <dialog
        ref={modal}
        className="annotation-dialog"
        onCancel={(event) => {
          if (saving) {
            event.preventDefault()
          }
        }}
        onClose={() => {
          setDialogMode(null)
          setDraft(null)
          setSaveError('')
        }}
      >
        {dialogMode === 'compose' ? (
          <form onSubmit={save}>
            <h2>{regionName(draft.kind)}</h2>
            <DictationField
              multiline
              label={t('image-annotations.remarks')}
              inputRef={input}
              value={note}
              required
              maxLength={1600}
              readOnly={saving}
              onValueChange={setNote}
            />
            {saveError && <p role="alert">{saveError}</p>}
            <div className="dialog-actions">
              <button
                type="button"
                className="button"
                disabled={saving}
                onClick={() => modal.current.close()}
              >
                {t('explorer.cancel')}
              </button>
              <button type="submit" className="button primary" disabled={saving || !note.trim()}>
                {saving ? t('experience.saving') : t('image-annotations.save-comment')}
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div className="annotation-dialog-heading">
              <h2>{t('image-annotations.comments-for-this-version')}</h2>
              <button
                type="button"
                className="button icon-button"
                aria-label={t('image-annotations.close-comment')}
                onClick={() => modal.current.close()}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {loadError && <p role="alert">{loadError}</p>}
            {!annotations.length && !loadError && (
              <p>{t('image-annotations.this-version-has-not-been-commented-on')}</p>
            )}
            <ul className="annotation-notes">
              {annotations
                .filter((annotation) => !selected || annotation.id === selected)
                .map((annotation) => (
                  <li key={annotation.id}>
                    <strong>{regionName(annotation.region.kind)}</strong>
                    <p>{annotation.note}</p>
                    <small>
                      {annotation.author} · {new Date(annotation.createdAt).toLocaleString(locale)}
                    </small>
                  </li>
                ))}
            </ul>
            {selected ? (
              <button type="button" className="button" onClick={() => setSelected(null)}>
                {t('image-annotations.view-all-notes')}
              </button>
            ) : (
              next !== null && (
                <button type="button" className="button" disabled={paging} onClick={more}>
                  {t('image-annotations.load-more')}
                </button>
              )
            )}
          </div>
        )}
      </dialog>
    </div>
  )
}
