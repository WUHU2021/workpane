import { useId, useLayoutEffect, useRef } from 'react'

/** An editor anchored to its property while the enclosing detail stays mounted. */
export function PropertyPopover({ label, open, onOpen, onClose, trigger, children, busy = false }) {
  const id = useId()
  const anchor = useRef(null)
  const popup = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => {
    if (!open) {
      return
    }
    const element = popup.current
    const source = anchor.current
    const visible = window.visualViewport
    const floating = typeof element.showPopover === 'function'
    if (floating) {
      element.showPopover()
      element.dataset.floating = 'true'
    }
    function position() {
      if (!floating) {
        return
      }
      const rect = source.getBoundingClientRect()
      const originX = visible?.offsetLeft ?? 0
      const originY = visible?.offsetTop ?? 0
      const width = Math.min(380, (visible?.width ?? innerWidth) - 24)
      const bottom = originY + (visible?.height ?? innerHeight)
      const below = bottom - rect.bottom - 16
      const above = rect.top - originY - 16
      const towardBottom = below >= Math.min(element.scrollHeight, 240) || below >= above
      const height = Math.min(420, Math.max(72, towardBottom ? below : above))
      element.style.width = width + 'px'
      element.style.left =
        Math.min(
          Math.max(rect.left, originX + 12),
          originX + (visible?.width ?? innerWidth) - width - 12,
        ) + 'px'
      element.style.maxHeight = height + 'px'
      element.style.top =
        (towardBottom
          ? Math.max(originY + 8, Math.min(rect.bottom + 6, bottom - height - 8))
          : Math.max(originY + 8, rect.top - Math.min(element.scrollHeight, height) - 6)) + 'px'
    }
    function outside(event) {
      if (!source.contains(event.target) && !element.contains(event.target)) {
        close.current()
      }
    }
    position()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(position) : null
    if (floating) {
      observer?.observe(element)
    }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', position, true)
    window.addEventListener('resize', position)
    visible?.addEventListener('resize', position)
    visible?.addEventListener('scroll', position)
    return () => {
      const returnFocus = element.contains(document.activeElement)
      observer?.disconnect()
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('scroll', position, true)
      window.removeEventListener('resize', position)
      visible?.removeEventListener('resize', position)
      visible?.removeEventListener('scroll', position)
      if (floating && element.matches(':popover-open')) {
        element.hidePopover()
      }
      if (returnFocus) {
        source.querySelector('button')?.focus({ preventScroll: true })
      }
    }
  }, [open])
  return (
    <div
      className="property-popover-anchor"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape' && !busy) {
          event.preventDefault()
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div ref={anchor}>
        {trigger({
          'aria-expanded': open,
          'aria-controls': open ? id : undefined,
          onClick: () => (open && !busy ? onClose() : onOpen()),
        })}
      </div>
      {open && (
        <div
          id={id}
          ref={popup}
          popover="manual"
          role="group"
          aria-label={label}
          className="property-popover"
        >
          {children}
        </div>
      )}
    </div>
  )
}
