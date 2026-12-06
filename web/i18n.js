import { galleryMode } from './browser-runtime.js'
import en from './locales/en-US.json' with { type: 'json' }
import zh from './locales/zh-CN.json' with { type: 'json' }

const preferenceKey = 'workpane.language'
const defaultLanguage = 'zh-CN'
const catalogs = { 'zh-CN': zh, 'en-US': en }
export const languages = { 'zh-CN': '简体中文', 'en-US': 'English' }

function browserLanguage() {
  const requested = new URLSearchParams(location.search).get('lang')
  if (Object.hasOwn(catalogs, requested)) {
    return requested
  }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

function initialLanguage() {
  if (
    typeof document !== 'undefined' &&
    document.documentElement.dataset.localeSource === 'browser'
  ) {
    return browserLanguage()
  }
  // The renderer sets <html lang> from the caller's preview locale.
  if (typeof document !== 'undefined' && location.pathname.startsWith('/experience-preview/')) {
    const language = navigator.language
    if (Object.hasOwn(catalogs, language)) {
      return language
    }
  }
  try {
    const saved = globalThis.localStorage?.getItem(preferenceKey)
    if (Object.hasOwn(catalogs, saved)) {
      return saved
    }
  } catch {
    /* Browsers may block access to storage. */
  }
  return defaultLanguage
}

export const locale = initialLanguage()
if (typeof document !== 'undefined') {
  document.documentElement.lang = locale
}

export function t(key, ...values) {
  const pattern = catalogs[locale][key] ?? catalogs[defaultLanguage][key] ?? key
  return pattern.replace(/\{(\d+)\}/g, (token, index) =>
    index < values.length ? String(values[index] ?? '') : token,
  )
}

const errors = new Map(
  Object.entries(zh)
    .filter(([key]) => key.startsWith('error.'))
    .map(([key, text]) => [text, key]),
)
export function localizeError(message) {
  const key = errors.get(message)
  return key ? t(key) : message
}

export function chooseLanguage(language) {
  if (language === locale || !Object.hasOwn(catalogs, language)) {
    return
  }
  if (galleryMode) {
    const url = new URL(location.href)
    url.searchParams.set('lang', language)
    location.assign(url)
    return
  }
  try {
    localStorage.setItem(preferenceKey, language)
  } catch {
    return
  }
  location.reload()
}
