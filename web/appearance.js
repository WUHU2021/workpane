import { useEffect, useLayoutEffect, useState } from 'react'
import { readPreference, writePreference } from './browser-runtime.js'

const appearanceKeys = {
  palette: 'workpane.appearance.palette',
  mode: 'workpane.appearance.mode',
}
const defaults = { palette: 'plum', mode: 'system' }

export const palettes = ['plum', 'ocean', 'forest', 'amber']
const modes = ['system', 'light', 'dark']

function readAppearance() {
  try {
    const palette = readPreference(appearanceKeys.palette)
    const mode = readPreference(appearanceKeys.mode)
    return {
      palette: palettes.includes(palette) ? palette : defaults.palette,
      mode: modes.includes(mode) ? mode : defaults.mode,
    }
  } catch {
    return defaults
  }
}

function applyAppearance({ palette, mode }, systemScheme) {
  const root = document.documentElement
  root.dataset.workpanePalette = palette
  const systemMode = systemScheme.matches ? 'dark' : 'light'
  root.dataset.colorScheme = mode === 'system' ? systemMode : mode
  const color = getComputedStyle(root).getPropertyValue('--canvas').trim()
  if (color) {
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.content = color
    })
  }
}

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance)
  useLayoutEffect(() => {
    const systemScheme = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => applyAppearance(appearance, systemScheme)
    apply()
    if (appearance.mode === 'system') {
      systemScheme.addEventListener('change', apply)
      return () => systemScheme.removeEventListener('change', apply)
    }
  }, [appearance])

  useEffect(() => {
    const sync = (event) => {
      if (event.key === null || Object.values(appearanceKeys).includes(event.key)) {
        setAppearance(readAppearance())
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function choose(key, value) {
    setAppearance((current) => ({ ...current, [key]: value }))
    try {
      writePreference(appearanceKeys[key], value)
    } catch {
      // The choice still applies for the current page when storage is blocked.
    }
  }

  return { ...appearance, choose }
}
