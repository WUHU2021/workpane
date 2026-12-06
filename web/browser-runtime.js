export const galleryMode = globalThis.document?.documentElement.dataset.workpaneMode === 'gallery'

let demoRequest
const demoPreferences = new Map()

export function setDemoRequest(handler) {
  demoRequest = handler
}

export function appRequest(path, options) {
  return galleryMode ? demoRequest(path, options) : fetch(path, options)
}

export const readPreference = (key) =>
  galleryMode ? demoPreferences.get(key) : globalThis.localStorage?.getItem(key)

export function writePreference(key, value) {
  if (galleryMode) {
    demoPreferences.set(key, value)
  } else {
    localStorage.setItem(key, value)
  }
}

// Gallery runs from a static project path. Hash navigation keeps every deep
// link on the same HTML file while the app works with its normal logical paths.
export function appHref(path) {
  if (!galleryMode || !path?.startsWith('/') || path.startsWith('//')) {
    return path
  }
  const prefix = location.pathname + location.search + '#'
  return path.startsWith(prefix) ? path : prefix + path
}

export function appLocation(href = location.href) {
  const url = new URL(href, location.href)
  return galleryMode && url.origin === location.origin && url.pathname === location.pathname
    ? new URL(url.hash.startsWith('#/') ? url.hash.slice(1) : '/', url.origin)
    : url
}
