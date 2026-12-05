// The web-push edge (spec 0005, "Push"): one send, TTL 1 h, urgency high,
// 10 s timeout. Never throws; the dispatcher acts on the outcome.
import { WebPushError, sendNotification } from 'web-push'
import type { Log } from '../log.ts'
import type { PushSender } from './types.ts'

export type VapidConfig = {
  readonly subject: string
  readonly publicKey: string
  readonly privateKey: string
}

export const PUSH_TTL_S = 3600
export const PUSH_TIMEOUT_MS = 10_000

export const createWebPushSender =
  (vapid: VapidConfig, log: Log): PushSender =>
  async (subscription, payload) => {
    try {
      const res = await sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        {
          vapidDetails: vapid,
          TTL: PUSH_TTL_S,
          urgency: 'high',
          timeout: PUSH_TIMEOUT_MS,
        },
      )
      const outcome = res.statusCode >= 200 && res.statusCode <= 299 ? 'accepted' : 'failed'
      return { outcome, statusCode: res.statusCode }
    } catch (error) {
      const status = error instanceof WebPushError ? error.statusCode : undefined
      if (status === 404 || status === 410) return { outcome: 'gone', statusCode: status }
      log.warn('push send failed', {
        host: new URL(subscription.endpoint).host,
        status,
        error: error instanceof Error ? error.message : String(error),
      })
      return { outcome: 'failed', statusCode: status ?? null }
    }
  }
