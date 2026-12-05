import { ECDH } from 'node:crypto'
import * as webPush from 'web-push'
import { Problem } from '../store.js'

const serviceHosts = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'push.apple.com',
])
export function validateSubscription(subscription) {
  const endpoint = new URL(subscription.endpoint)
  const host = endpoint.hostname
  if (
    endpoint.protocol !== 'https:' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.port ||
    endpoint.hash ||
    (!serviceHosts.has(host) && !host.endsWith('.push.apple.com'))
  ) {
    throw new Problem(400, '此浏览器的推送服务尚未启用。')
  }
  try {
    ECDH.convertKey(Buffer.from(subscription.keys.p256dh, 'base64url'), 'prime256v1')
  } catch {
    throw new Problem(400, '设备密钥无效。')
  }
  return { ...subscription, endpoint: endpoint.href }
}

export const pushLevels = {
  information: { urgency: 'low', lifetime: 86400_000 },
  normal: { urgency: 'normal', lifetime: 7200_000 },
  time_sensitive: { urgency: 'high', lifetime: 900_000 },
  alarm: { urgency: 'high', lifetime: 300_000 },
}
export const newPushKeys = () => webPush.generateVAPIDKeys()
export function pushTransport(vapidDetails) {
  return async ({ subscription, payload, urgency, ttl }) => {
    try {
      const response = await webPush.sendNotification(
        validateSubscription(subscription),
        JSON.stringify(payload),
        {
          TTL: ttl,
          urgency,
          timeout: 8000,
          vapidDetails,
          contentEncoding: 'aes128gcm',
        },
      )
      return { state: 'accepted', status: response.statusCode }
    } catch (error) {
      const { statusCode: status } = error
      if (status === 404 || status === 410) {
        return { state: 'failed', status, deactivate: true }
      }
      if (status === 429) {
        const header = error.headers?.['retry-after']
        const delay = /^\d{1,8}$/.test(header)
          ? Number(header) * 1000
          : Date.parse(header) - Date.now()
        return {
          state: 'retry',
          status,
          delay: Math.max(1000, Number.isFinite(delay) ? delay : 2000),
        }
      }
      if (status >= 400 && status < 500) {
        return { state: 'failed', status }
      }
      // Network and server failures can be ambiguous once the request has started.
      return { state: 'uncertain', status }
    }
  }
}
