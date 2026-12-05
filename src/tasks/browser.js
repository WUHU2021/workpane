import { reminderRead } from './inputs.js'
import { Problem } from '../store.js'
import { pushLevels, pushTransport } from './push.js'

export function taskScheduler(store, transport, { interval = 250, now = Date.now } = {}) {
  let pending
  const health = { lastTickAt: null, errorAt: null, pushEnabled: Boolean(transport) }
  async function tick() {
    store.materialize(Boolean(transport))
    health.lastTickAt = now()
    health.errorAt = null
    if (!transport) {
      return
    }
    // Each slot claims and fences one attempt synchronously before handing off to transport.
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        const item = store.claim()
        if (!item) {
          return
        }
        const target = item.taskId
          ? '/tasks?task=' + item.taskId + '&notice=' + item.noticeId
          : '/notifications?notice=' + item.noticeId
        let result
        try {
          const payload = { title: item.title, level: item.level, url: target, id: item.noticeId }
          if (item.body) {
            payload.body = item.body
          }
          result = await transport({
            subscription: item.subscription,
            payload,
            urgency: pushLevels[item.level].urgency,
            ttl: Math.max(0, Math.floor((item.expiresAt - now()) / 1000)),
          })
        } catch {
          result = { state: 'uncertain' }
        }
        store.settle(item, result)
      }),
    )
  }
  // Slow push endpoints must not delay materialization of subsequent occurrences.
  function run() {
    try {
      if (pending) {
        store.materialize(Boolean(transport))
        health.lastTickAt = now()
        return
      }
      pending = tick()
        .catch(() => {
          health.errorAt = now()
        })
        .finally(() => {
          pending = null
        })
    } catch {
      health.errorAt = now()
    }
  }
  const timer = setInterval(run, interval)
  timer.unref()
  return {
    health,
    async close() {
      clearInterval(timer)
      await pending
    },
  }
}

export function taskBrowserRoutes(
  store,
  { workspaces, canonicalOrigin, pushDisabled = false, subject },
) {
  const vapid = pushDisabled ? null : store.keys()
  const contact = subject || (canonicalOrigin.protocol === 'https:' ? canonicalOrigin.origin : null)
  const scheduler = taskScheduler(
    store,
    vapid && contact ? pushTransport({ ...vapid, subject: contact }) : null,
  )
  const reads = {
    '/api/browser/tasks': (actor, query) => store.listTasks(actor, query),
    '/api/browser/notifications': (actor, query) => ({
      ...store.listCenter(actor, query),
      scheduler: scheduler.health,
    }),
    '/api/browser/reminders/item': (actor, query) =>
      store.reminderDetails(actor, reminderRead.parse(query).id),
    '/api/browser/task-settings': (actor) => ({
      preferences: store.getPreferences(actor),
      preferencesSaved: store.hasPreferences(actor),
      devices: store.devices(actor),
      publicKey: (contact && vapid?.publicKey) || null,
    }),
    '/api/browser/task-scope-counts': (actor) => store.taskScopeCounts(actor),
    '/api/browser/task-workspaces': (_, query) => workspaces(query),
  }
  const writes = {
    '/api/browser/tasks/create': (actor, input) => store.writeTask(actor, input, 'create'),
    '/api/browser/tasks/update': (actor, input) => store.writeTask(actor, input, 'update'),
    '/api/browser/tasks/comment': (actor, input) => store.writeTask(actor, input, 'comment'),
    '/api/browser/reminders/save': (actor, input) => store.writeReminder(actor, input),
    '/api/browser/reminders/cancel': (actor, input) => store.writeReminder(actor, input, true),
    '/api/browser/notifications/receipt': (actor, input) => store.receipt(actor, input),
    '/api/browser/task-settings': (actor, input) => store.setPreferences(actor, input),
    '/api/browser/push/register': (actor, input) => {
      if (!contact || !vapid) {
        throw new Problem(503, '此实例未配置 Web Push。')
      }
      return store.register(actor, input)
    },
    '/api/browser/push/revoke': (actor, input) => store.revoke(actor, input),
  }
  return {
    close: () => scheduler.close(),
    async route(req, { url, origin, identity, remote, read, body }) {
      // This route is a first-party UI endpoint. The MCP/loopback token alone carries no Tasks access.
      if (
        req.headers.authorization ||
        req.headers['sec-fetch-site'] !== 'same-origin' ||
        req.headers['x-workpane-ui'] !== 'tasks' ||
        (!read && req.headers.origin !== origin.origin)
      ) {
        throw new Problem(403, 'Same-origin Workpane browser required')
      }
      const action = (read ? reads : writes)[url.pathname]
      if (!action) {
        throw new Problem(404, 'Browser Task route not found')
      }
      const actor = { id: identity, verified: remote, webNavigation: true }
      return action(actor, read ? Object.fromEntries(url.searchParams) : await body(req, 32_768))
    },
  }
}
