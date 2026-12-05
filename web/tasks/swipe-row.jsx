import { useRef, useState } from 'react'

// Horizontal intent reveals an explicit action; releasing never mutates data.
export function SwipeRow({ children, className = '', left, right, disabled = false }) {
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const gesture = useRef(null)
  const suppress = useRef(0)
  const reset = () => {
    gesture.current = null
    setDragging(false)
    setOffset(0)
  }
  function end(event) {
    const start = gesture.current
    if (!start || start.id !== event.pointerId) {
      return
    }
    gesture.current = null
    setDragging(false)
    if (start.horizontal) {
      suppress.current = Date.now() + 350
      setOffset((value) => (Math.abs(value) > 36 ? Math.sign(value) * 88 : 0))
    }
  }
  return (
    <li
      className={'swipe-row ' + className + (dragging ? ' is-dragging' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          reset()
        }
      }}
    >
      <div className="swipe-actions" aria-hidden={!offset}>
        {right && offset > 0 && (
          <button
            className={'swipe-action swipe-right ' + (right.tone || '')}
            tabIndex={dragging ? -1 : 0}
            disabled={disabled}
            onClick={() => {
              reset()
              right.run()
            }}
          >
            <right.icon size={20} />
            <span>{right.label}</span>
          </button>
        )}
        {left && offset < 0 && (
          <button
            className={'swipe-action swipe-left ' + (left.tone || '')}
            tabIndex={dragging ? -1 : 0}
            disabled={disabled}
            onClick={() => {
              reset()
              left.run()
            }}
          >
            <left.icon size={20} />
            <span>{left.label}</span>
          </button>
        )}
      </div>
      <div
        className="swipe-surface"
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => {
          if (
            (!left && !right) ||
            disabled ||
            e.pointerType === 'mouse' ||
            e.clientX < 28 ||
            e.clientX > innerWidth - 28 ||
            e.target.closest('.task-check,.ux-receipt')
          ) {
            return
          }
          gesture.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            base: offset,
            horizontal: false,
          }
        }}
        onPointerMove={(e) => {
          const start = gesture.current
          if (!start || start.id !== e.pointerId) {
            return
          }
          const dx = e.clientX - start.x
          const dy = e.clientY - start.y
          if (!start.horizontal) {
            if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
              gesture.current = null
              return
            }
            if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.6) {
              return
            }
            if (!start.base && ((dx > 0 && !right) || (dx < 0 && !left))) {
              gesture.current = null
              return
            }
            start.horizontal = true
            setDragging(true)
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          const next = start.base + dx
          setOffset(Math.max(left ? -100 : 0, Math.min(right ? 100 : 0, next)))
        }}
        onPointerUp={end}
        onPointerCancel={reset}
        onClickCapture={(e) => {
          if (offset || Date.now() < suppress.current) {
            e.preventDefault()
            e.stopPropagation()
            if (!gesture.current) {
              setOffset(0)
            }
          }
        }}
      >
        {children}
      </div>
    </li>
  )
}
