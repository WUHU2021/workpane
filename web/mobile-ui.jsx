import { appHref, galleryMode } from './browser-runtime.js'
import { t } from './i18n.js'
import { useLayoutEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Bell,
  ChevronDown,
  ChevronUp,
  House,
  Layers3,
  ListTodo,
  RotateCw,
  Settings,
  X,
} from 'lucide-react'
import './mobile.css'

export function IconAction({ icon: Icon, label, children, ...props }) {
  return (
    <button type="button" className="mobile-icon" aria-label={label} title={label} {...props}>
      <Icon size={17} aria-hidden="true" />
      {children}
    </button>
  )
}

export function Sections({ items, value, onChange, label }) {
  const refs = useRef({})
  return (
    <div className="mobile-sections" role="group" aria-label={label}>
      {items.map(([key, name], index) => (
        <button
          key={key}
          type="button"
          ref={(node) => {
            refs.current[key] = node
          }}
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) {
              return
            }
            event.preventDefault()
            const next =
              items[
                (items.length + index + (event.key === 'ArrowRight' ? 1 : -1)) % items.length
              ][0]
            refs.current[next]?.focus()
            onChange(next)
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

export function ShellBar({
  current,
  workspace,
  scope = workspace,
  tasks = true,
  hidden = false,
  actions,
  onWorkspaceCatalog,
  catalogOpen,
}) {
  function handleWorkspaceClick(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    onWorkspaceCatalog()
  }
  const suffix = scope ? '?workspace=' + encodeURIComponent(scope) : ''
  const links = [
    ['home', t('global-home.home'), '/', House],
    ['workspaces', t('collaboration.workspace'), '/workspaces', Layers3],
    ['tasks', t('mobile-ui.tasks'), '/tasks' + suffix, ListTodo],
    ['notifications', t('mobile-ui.notifications'), '/notifications' + suffix, Bell],
    ['settings', t('mobile-ui.settings'), '/settings', Settings],
  ]
  return (
    <header className="core-navbar craft-theme" hidden={hidden}>
      <div className="core-navbar-inner">
        <nav className="mobile-shell-links" aria-label={t('mobile-ui.main-navigation')}>
          {links.map(([key, label, href, Icon], index) =>
            index < 2 || key === 'settings' || tasks ? (
              <a
                key={key}
                data-core-focus={key}
                href={appHref(href)}
                aria-label={label}
                title={label}
                aria-current={current === key ? 'page' : undefined}
                aria-expanded={key === 'workspaces' && onWorkspaceCatalog ? catalogOpen : undefined}
                onClick={
                  key === 'workspaces' && onWorkspaceCatalog ? handleWorkspaceClick : undefined
                }
              >
                <Icon size={20} aria-hidden="true" />
              </a>
            ) : (
              <span key={key} className="core-nav-slot" aria-hidden="true" />
            ),
          )}
          <button
            type="button"
            className="core-nav-reload"
            aria-label={t(galleryMode ? 'gallery.reset' : 'mobile-ui.refresh-page')}
            title={t(galleryMode ? 'gallery.reset' : 'mobile-ui.refresh-page')}
            onClick={() => window.location.reload()}
          >
            <RotateCw size={20} aria-hidden="true" />
          </button>
        </nav>
        {actions}
      </div>
    </header>
  )
}

export function MobilePanel({
  title,
  onClose,
  children,
  variant = '',
  half = false,
  overlay = false,
  actions,
  footer,
}) {
  const id = useId()
  const panel = useRef(null)
  const layer = useRef(null)
  const previousFocus = useRef(document.activeElement)
  const drag = useRef(null)
  const [expanded, setExpanded] = useState(!half)
  useLayoutEffect(() => {
    const target = previousFocus.current
    const element = panel.current
    const shell = layer.current
    const viewport = window.visualViewport
    const position = () => {
      const viewport = window.visualViewport
      const visible = viewport && Math.abs(viewport.scale - 1) < 0.02
      shell.style.setProperty('--sheet-top', (visible ? viewport.offsetTop : 0) + 'px')
      shell.style.setProperty(
        '--sheet-height',
        (visible ? viewport.height : window.innerHeight) + 'px',
      )
      shell.classList.toggle('sheet-short', (visible ? viewport.height : innerHeight) < 480)
      shell.classList.toggle(
        'sheet-keyboard',
        Boolean(visible && innerHeight - viewport.height > 100),
      )
    }
    position()
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    window.addEventListener('resize', position)
    if (!element.contains(document.activeElement)) {
      element.focus({ preventScroll: true })
    }
    return () => {
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
      window.removeEventListener('resize', position)
      queueMicrotask(() => {
        if (
          target?.isConnected &&
          !target.closest('iframe,[inert]') &&
          !document.activeElement?.closest('.mobile-panel')
        ) {
          target.focus({ preventScroll: true })
        } else if (
          target?.isConnected &&
          target.closest('.mobile-panel') &&
          !target.closest('[inert]')
        ) {
          target.focus({ preventScroll: true })
        }
      })
    }
  }, [])
  useLayoutEffect(() => {
    if (!overlay) {
      return
    }
    const shell = layer.current
    const restore = [
      document.getElementById('root'),
      ...document.querySelectorAll('.mobile-sheet-layer'),
    ].filter((node) => node && node !== shell && !node.inert)
    restore.forEach((node) => {
      node.inert = true
    })
    return () =>
      restore.forEach((node) => {
        node.inert = false
      })
  }, [overlay])
  return createPortal(
    <div ref={layer} className={'mobile-sheet-layer' + (overlay ? ' is-modal' : '')}>
      {overlay && (
        <button
          type="button"
          className="mobile-scrim"
          aria-label={t('assets.close') + title}
          onClick={onClose}
          tabIndex={-1}
        />
      )}
      <section
        ref={panel}
        role="dialog"
        aria-modal={overlay || undefined}
        aria-labelledby={id}
        tabIndex={-1}
        className={'mobile-panel ' + variant + (expanded ? ' mobile-expanded' : '')}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
            return
          }
          if (!overlay || event.key !== 'Tab') {
            return
          }
          const controls = [
            ...panel.current.querySelectorAll(
              'button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href],summary,[tabindex="0"]',
            ),
          ].filter((node) => node.getClientRects().length)
          if (!controls.length) {
            event.preventDefault()
            return
          }
          if (
            event.shiftKey &&
            (document.activeElement === controls[0] || document.activeElement === panel.current)
          ) {
            event.preventDefault()
            controls.at(-1).focus()
          } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
            event.preventDefault()
            controls[0].focus()
          }
        }}
      >
        {half && (
          <button
            type="button"
            className="mobile-handle"
            aria-label={expanded ? t('mobile-ui.close-panel') : t('mobile-ui.expand-panel')}
            onPointerDown={(event) => {
              drag.current = event.clientY
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerUp={(event) => {
              if (drag.current !== null && Math.abs(drag.current - event.clientY) > 24) {
                setExpanded(drag.current > event.clientY)
                drag.current = 'dragged'
              } else {
                drag.current = null
              }
            }}
            onClick={() => {
              if (drag.current !== 'dragged') {
                setExpanded((value) => !value)
              }
              drag.current = null
            }}
          >
            {expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        )}
        <header className="mobile-panel-header">
          <h2 id={id}>{title}</h2>
          <div>
            {actions}
            <IconAction icon={X} label={t('assets.close')} onClick={onClose} />
          </div>
        </header>
        <div className="mobile-panel-content">{children}</div>
        {footer && <footer className="mobile-panel-footer">{footer}</footer>}
      </section>
    </div>,
    document.body,
  )
}
