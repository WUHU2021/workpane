const taskRoute =
  /^\/(?:tasks\?task=[a-f0-9-]{36}&notice=[a-f0-9-]{36}|notifications\?notice=[a-f0-9-]{36})$/

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

const localeCache = 'workpane-notification-language'
const localePath = '/workpane-notification-language'

self.addEventListener('message', (event) => {
  const { type, fallbackTitle } = event.data || {}
  if (
    type !== 'workpane.notification.locale' ||
    typeof fallbackTitle !== 'string' ||
    fallbackTitle.length > 100 ||
    !fallbackTitle.trim()
  ) {
    return
  }
  event.waitUntil(
    caches.open(localeCache).then((cache) => cache.put(localePath, new Response(fallbackTitle))),
  )
})

self.addEventListener('push', (event) => {
  let target = '/notifications'
  let id
  let title
  let body
  try {
    const payload = event.data?.json()
    if (typeof payload?.title === 'string' && payload.title.trim()) {
      title = payload.title
    }
    if (typeof payload?.body === 'string' && payload.body.trim()) {
      body = payload.body
    }
    if (typeof payload?.url === 'string' && taskRoute.test(payload.url)) {
      target = payload.url
      id = new URL(target, self.location.origin).searchParams.get('notice')
    }
  } catch {
    /* Always show a user-visible notification even if its payload is unavailable. */
  }
  const options = { icon: '/workpane-192.png', tag: id || undefined, data: target }
  if (body) {
    options.body = body
  }
  event.waitUntil(
    (async () => {
      if (!title) {
        try {
          title = await (await caches.match(localePath, { cacheName: localeCache }))?.text()
        } catch {}
      }
      return self.registration.showNotification(title || 'Workpane', options)
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = event.notification.data
  const target = new URL(taskRoute.test(path) ? path : '/notifications', self.location.origin)
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const window = windows.find((client) => client.url === target.href)
      if (window) {
        // Clicking an already-open destination still needs an observable receipt.
        try {
          window.postMessage({
            type: 'workpane.notification.open',
            path: target.pathname + target.search,
          })
        } catch {}
        return window.focus()
      }
      return self.clients.openWindow(target.href)
    })(),
  )
})
