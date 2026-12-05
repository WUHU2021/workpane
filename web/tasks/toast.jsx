import { t } from '../i18n.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X } from 'lucide-react'

export function useToast() {
  const [toast, setToast] = useState(null)
  const show = useCallback((text) => setToast(text ? { id: crypto.randomUUID(), text } : null), [])
  const dismiss = useCallback(() => setToast(null), [])
  return [toast, show, dismiss]
}
export function Toast({ toast, onDismiss, children, busy = false }) {
  return toast
    ? createPortal(
        <ToastMessage key={toast.id} text={toast.text} onDismiss={onDismiss} busy={busy}>
          {children}
        </ToastMessage>,
        document.body,
      )
    : null
}
function ToastMessage({ text, onDismiss, children, busy }) {
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [pressed, setPressed] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const remaining = useRef(3000)
  const bar = useRef(null)
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  useEffect(() => {
    const change = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  useEffect(() => {
    if (hover || focus || pressed || hidden || busy) {
      return
    }
    let frame
    let last = performance.now()
    const tick = (now) => {
      remaining.current = Math.max(0, remaining.current - (now - last))
      last = now
      if (bar.current) {
        bar.current.style.transform = `scaleX(${remaining.current / 3000})`
      }
      if (remaining.current <= 0) {
        dismiss.current()
      } else {
        frame = requestAnimationFrame(tick)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [hover, focus, pressed, hidden, busy])
  return (
    <aside
      className="core-toast"
      aria-label={t('toast.operational-feedback')}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') {
          setHover(true)
        }
      }}
      onPointerLeave={() => {
        setHover(false)
        setPressed(false)
      }}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onFocusCapture={() => setFocus(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setFocus(false)
        }
      }}
    >
      <Check size={18} aria-hidden="true" />
      <span role="status" aria-live="polite" aria-atomic="true">
        {text}
      </span>
      {children}
      <button className="toast-close" aria-label={t('toast.close-hint')} onClick={onDismiss}>
        <X size={17} />
      </button>
      <div className="toast-track" aria-hidden="true">
        <div ref={bar} />
      </div>
    </aside>
  )
}
