import type { FaultDto, Locale, PushPlatform } from '@solar/shared'

/** One transition to tell the phones about. */
export type PushEvent = {
  readonly kind: 'started' | 'cleared'
  readonly fault: FaultDto
}

/** A stored push subscription, as the sender needs it. */
export type Subscription = {
  readonly id: number
  readonly platform: PushPlatform
  readonly endpoint: string
  readonly p256dh: string
  readonly auth: string
  readonly locale: Locale
}

/** What one send came to: a 2xx, a 404 or 410 (delete it), or anything else (retry once). */
export type SendOutcome = 'accepted' | 'gone' | 'failed'

/** One send's outcome with the push service's status code (null on a network error). */
export type SendResult = { readonly outcome: SendOutcome; readonly statusCode: number | null }

/** The web-push edge: sends one payload to one subscription. Never throws. */
export type PushSender = (subscription: Subscription, payload: string) => Promise<SendResult>
