import { appRequest, writePreference } from './browser-runtime.js'
import { chooseLanguage, languages, locale, t } from './i18n.js'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Bell, Check, Languages, Palette } from 'lucide-react'
import { ShellBar } from './mobile-ui.jsx'
import PushSettings from './tasks/push-settings.jsx'
import './settings.css'

const paletteKey = 'workpane.appearance.palette'
const palettes = {
  plum: t('settings.plum'),
  ocean: t('settings.ocean'),
  forest: t('settings.forest'),
  amber: t('settings.amber'),
}
const validatePalette = (value) => (Object.hasOwn(palettes, value) ? value : 'plum')

export function useAppearance() {
  const [palette, setPalette] = useState(() =>
    validatePalette(document.documentElement.dataset.workpanePalette),
  )
  useLayoutEffect(() => {
    document.documentElement.dataset.workpanePalette = palette
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    const updateThemeColor = () => {
      const color = getComputedStyle(document.documentElement)
        .getPropertyValue('--palette-canvas')
        .trim()
      document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
        meta.content = color || (meta.media.includes('dark') ? '#201a20' : '#f8f5ef')
      })
    }
    updateThemeColor()
    scheme.addEventListener('change', updateThemeColor)
    return () => scheme.removeEventListener('change', updateThemeColor)
  }, [palette])
  useEffect(() => {
    const sync = (event) => {
      if (event.key === paletteKey) {
        setPalette(validatePalette(event.newValue))
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function choose(value) {
    setPalette(value)
    try {
      writePreference(paletteKey, value)
    } catch {}
  }
  return { palette, choose }
}

export function SettingsPage({ appearance, worker, workerError }) {
  const [tasks, setTasks] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    appRequest('/api/version', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error('Unable to read Workpane capabilities')
        }
        return response.json()
      })
      .then((value) => setTasks(value.tasks === true))
      .catch(() => {})
    return () => controller.abort()
  }, [])
  return (
    <div className="craft-theme settings-page task-portal">
      <ShellBar current="settings" tasks={tasks !== false} />
      <main className="settings-content">
        <h1 tabIndex={-1}>{t('mobile-ui.settings')}</h1>
        <section className="settings-group" aria-labelledby="language-heading">
          <h2 id="language-heading">
            <Languages size={20} aria-hidden="true" />
            {t('general.language')}
          </h2>
          <select
            className="settings-language"
            aria-labelledby="language-heading"
            value={locale}
            onChange={(event) => chooseLanguage(event.target.value)}
          >
            {Object.entries(languages).map(([value, name]) => (
              <option key={value} value={value} lang={value}>
                {name}
              </option>
            ))}
          </select>
        </section>
        <section className="settings-group" aria-labelledby="appearance-heading">
          <h2 id="appearance-heading">
            <Palette size={20} aria-hidden="true" />
            {t('settings.appearance')}
          </h2>
          <fieldset className="palette-picker">
            <legend>{t('settings.color-palette')}</legend>
            <div className="palette-options">
              {Object.entries(palettes).map(([value, label]) => (
                <label key={value} className="palette-option" data-workpane-palette={value}>
                  <input
                    type="radio"
                    name="palette"
                    checked={appearance.palette === value}
                    onChange={() => appearance.choose(value)}
                  />
                  <span className="palette-preview" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{label}</span>
                  {appearance.palette === value && (
                    <Check size={16} className="palette-check" aria-hidden="true" />
                  )}
                </label>
              ))}
            </div>
          </fieldset>
        </section>
        {tasks && (
          <section className="settings-group" aria-labelledby="notifications-heading">
            <h2 id="notifications-heading">
              <Bell size={20} aria-hidden="true" />
              {t('mobile-ui.notifications')}
            </h2>
            <PushSettings worker={worker} workerError={workerError} />
          </section>
        )}
      </main>
    </div>
  )
}
