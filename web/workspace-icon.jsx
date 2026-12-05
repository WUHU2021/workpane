import { t } from './i18n.js'
import { useId, useRef, useState } from 'react'
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  Code2,
  Heart,
  House,
  Layers3,
  Mountain,
  Plane,
} from 'lucide-react'
import { isWorkspaceEmoji, workspaceIconPresets } from '../src/workspace-icons.js'
import { MobilePanel } from './mobile-ui.jsx'
import './workspace-icon.css'

const presets = {
  mountain: [Mountain, t('workspace-icon.mountain')],
  plane: [Plane, t('workspace-icon.travel')],
  briefcase: [Briefcase, t('workspace-icon.work')],
  home: [House, t('workspace-icon.family')],
  book: [BookOpen, t('workspace-icon.reading')],
  calendar: [CalendarDays, t('workspace-icon.calendar')],
  code: [Code2, t('workspace-icon.code')],
  heart: [Heart, t('workspace-icon.heart')],
}

export function WorkspaceIcon({ icon, size = 19 }) {
  if (icon?.kind === 'emoji') {
    return (
      <span className="workspace-emoji" aria-hidden="true">
        {icon.value}
      </span>
    )
  }
  const Glyph = icon?.kind === 'preset' ? (presets[icon.value]?.[0] ?? Layers3) : Layers3
  return <Glyph size={size} aria-hidden="true" />
}

export function WorkspaceIconEditor({ workspace, save, onClose }) {
  const form = useId()
  const [choice, setChoice] = useState(
    workspace.icon?.kind === 'emoji' ? 'emoji' : (workspace.icon?.value ?? 'default'),
  )
  const [emoji, setEmoji] = useState(workspace.icon?.kind === 'emoji' ? workspace.icon.value : '')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const [error, setError] = useState('')
  const value = emoji.trim()
  const needsEmoji = choice === 'emoji'
  const valid = !needsEmoji || isWorkspaceEmoji(value)
  return (
    <MobilePanel
      title={t('workspace-icon.workspace-icon')}
      onClose={() => {
        if (!lock.current) {
          onClose()
        }
      }}
      variant="mobile-modal"
      overlay
      footer={
        <>
          <button type="button" disabled={busy} onClick={onClose}>
            {t('explorer.cancel')}
          </button>
          <button type="submit" form={form} disabled={!valid || busy}>
            {t('workspace-icon.save-icon')}
          </button>
        </>
      }
    >
      <form
        id={form}
        className="workspace-icon-editor"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!valid || lock.current) {
            return
          }
          lock.current = true
          setBusy(true)
          setError('')
          const icon = needsEmoji
            ? { kind: 'emoji', value }
            : choice === 'default'
              ? null
              : { kind: 'preset', value: choice }
          try {
            await save(workspace.id, icon)
            onClose()
          } catch (failure) {
            setError(failure.message)
          } finally {
            lock.current = false
            setBusy(false)
          }
        }}
      >
        <fieldset disabled={busy}>
          <legend>{workspace.title}</legend>
          <div className="workspace-icon-options">
            {[
              ['default', t('workspace-icon.default')],
              ...workspaceIconPresets.map((key) => [key, presets[key][1]]),
            ].map(([key, label]) => (
              <label key={key}>
                <input
                  type="radio"
                  name="workspace-icon"
                  checked={choice === key}
                  onChange={() => setChoice(key)}
                />
                <WorkspaceIcon icon={key === 'default' ? null : { kind: 'preset', value: key }} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <label className="workspace-icon-custom">
            <input
              type="radio"
              name="workspace-icon"
              checked={needsEmoji}
              onChange={() => setChoice('emoji')}
            />
            <span>{t('workspace-icon.custom-emoji')}</span>
          </label>
          {needsEmoji && (
            <div className="workspace-icon-entry">
              <label htmlFor={form + '-emoji'}>Emoji</label>
              <input
                type="text"
                id={form + '-emoji'}
                value={emoji}
                maxLength={32}
                placeholder="🎿"
                autoComplete="off"
                aria-invalid={Boolean(value) && !valid}
                aria-describedby={value && !valid ? form + '-error' : undefined}
                onChange={(event) => {
                  setEmoji(event.target.value)
                  setError('')
                }}
              />
              {value && !valid && (
                <small id={form + '-error'}>{t('error.please-enter-an-emoji')}</small>
              )}
            </div>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </MobilePanel>
  )
}
