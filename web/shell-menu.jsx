import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'

const availableItems = (menu) => [...menu.querySelectorAll('[data-menu-item]:not(:disabled)')]

export function ShellMenu({ label, icon: Icon, children, onOpen, anchorRef }) {
  const menuId = useId()
  const trigger = useRef(null)
  const menu = useRef(null)
  const [open, setOpen] = useState(false)
  const [section, setSection] = useState(null)
  const prepared = useRef(false)

  function close(returnFocus = true) {
    setOpen(false)
    setSection(null)
    if (returnFocus) {
      trigger.current?.focus({ preventScroll: true })
    }
  }

  useLayoutEffect(() => {
    if (!open) {
      return
    }
    const popup = menu.current
    const anchor = trigger.current
    function move() {
      const target = anchor.getBoundingClientRect()
      const spaceBelow = innerHeight - target.bottom - 6
      const spaceAbove = target.top - 6
      const below = popup.scrollHeight + 8 <= spaceBelow || spaceBelow >= spaceAbove
      const available = Math.max(80, (below ? spaceBelow : spaceAbove) - 5)
      popup.style.maxHeight = available + 'px'
      popup.style.left =
        Math.max(
          6,
          Math.min(target.right - popup.offsetWidth, innerWidth - popup.offsetWidth - 6),
        ) + 'px'
      popup.style.top =
        (below ? target.bottom + 3 : Math.max(6, target.top - popup.offsetHeight - 3)) + 'px'
    }
    function outside(event) {
      if (!anchor.contains(event.target) && !popup.contains(event.target)) {
        close(false)
      }
    }
    const blur = () => close(false)
    move()
    availableItems(popup)[0]?.focus({ preventScroll: true })
    const observer = new ResizeObserver(move)
    observer.observe(popup)
    window.addEventListener('resize', move)
    window.addEventListener('blur', blur)
    document.addEventListener('pointerdown', outside, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', move)
      window.removeEventListener('blur', blur)
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [open, section])

  function keys(event) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
      }
      event.stopPropagation()
      close()
      return
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      return
    }
    const items = availableItems(menu.current)
    if (!items.length) {
      return
    }
    event.preventDefault()
    const focused = items.indexOf(document.activeElement)
    const target =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (focused + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[target].focus()
  }

  function toggle() {
    if (open) {
      close()
      return
    }
    if (!prepared.current) {
      onOpen?.()
    }
    prepared.current = false
    setOpen(true)
  }

  return (
    <>
      <button
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className="button icon-button shell-menu-trigger"
        ref={(element) => {
          trigger.current = element
          if (anchorRef) {
            anchorRef.current = element
          }
        }}
        onPointerDown={() => {
          if (!open) {
            onOpen?.()
            prepared.current = true
          }
        }}
        onPointerCancel={() => {
          prepared.current = false
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            toggle()
          }
        }}
        onClick={toggle}
      >
        <Icon size={17} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            className="shell-menu"
            id={menuId}
            ref={menu}
            role="menu"
            aria-label={label}
            onKeyDown={keys}
          >
            {children({
              section,
              setSection,
              run: (callback) => {
                close()
                callback()
              },
            })}
          </div>,
          document.body,
        )}
    </>
  )
}

export function ShellMenuItem({ icon: Icon, children, onClick, disabled, checked }) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      disabled={disabled}
      data-menu-item
      className="shell-menu-item"
      tabIndex={-1}
      onClick={onClick}
    >
      {Icon && <Icon size={16} aria-hidden="true" />}
      <span>{children}</span>
      {checked && <Check size={14} aria-hidden="true" />}
    </button>
  )
}
