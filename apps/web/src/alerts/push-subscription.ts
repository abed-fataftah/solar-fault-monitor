// Pure pieces of the alerts switch (spec 0005, AC-11): which state to show,
// the VAPID key bytes, and the subscribe body. The browser calls live in
// use-alerts.ts.
import {
  PushSubscribeBodySchema,
  err,
  ok,
  type Locale,
  type PushSubscribeBody,
  type Result,
} from '@solar/shared'

export type AlertsState = 'unsupported' | 'not_installed' | 'off' | 'on' | 'blocked' | 'busy'

export type AlertsFacts = {
  /** Running from the Home Screen (`display-mode: standalone`, or iOS `navigator.standalone`). */
  readonly standalone: boolean
  /** `serviceWorker`, `PushManager` and `Notification` all exist. */
  readonly pushSupported: boolean
  readonly permission: NotificationPermission | null
  /** The browser still holds a push subscription. */
  readonly subscribed: boolean
}

/**
 * The installed check comes first: iPhone Safari in a tab has no PushManager,
 * and the useful hint there is "add to Home Screen", not "not supported". The
 * same rule hides the switch in an Android browser tab, on purpose.
 */
export const alertsState = (facts: AlertsFacts): AlertsState => {
  if (!facts.standalone) return 'not_installed'
  if (!facts.pushSupported) return 'unsupported'
  if (facts.permission === 'denied') return 'blocked'
  // Permission granted but no subscription left: show off, and a tap subscribes again.
  return facts.permission === 'granted' && facts.subscribed ? 'on' : 'off'
}

/** The VAPID public key (URL safe base64) as the bytes `applicationServerKey` wants. */
export const vapidKeyBytes = (base64Url: string): Uint8Array<ArrayBuffer> => {
  const padded = base64Url.padEnd(base64Url.length + ((4 - (base64Url.length % 4)) % 4), '=')
  const binary = atob(padded.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0))
}

/** `PushSubscription.toJSON()` plus the app language, checked against the shared schema. */
export const subscribeBody = (
  json: PushSubscriptionJSON,
  locale: Locale,
): Result<PushSubscribeBody, string> => {
  const parsed = PushSubscribeBodySchema.safeParse({
    endpoint: json.endpoint,
    keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
    locale,
  })
  return parsed.success ? ok(parsed.data) : err(parsed.error.issues[0]?.message ?? 'invalid')
}

export type OpenCheck<S> = {
  /** The browser's push subscription, or null. */
  readonly read: () => Promise<S | null>
  /** Posts the subscription to the server again. */
  readonly save: (subscription: S) => Promise<void>
  readonly permission: () => NotificationPermission
  /** Shows a state; skipped by the caller once the page is gone. */
  readonly show: (state: AlertsState) => void
}

/**
 * On app open: show the real switch state, and post the subscription again
 * while on. Only a failed browser read means "off". A failed re-post (the
 * server asleep, a timeout) leaves the switch on, because the subscription
 * still exists in the browser and on the server; the next open posts again.
 */
export const checkOnOpen = async <S>(deps: OpenCheck<S>): Promise<void> => {
  const read = await deps.read().then(
    (subscription) => ({ ok: true, subscription }) as const,
    () => ({ ok: false }) as const,
  )
  if (!read.ok) return deps.show('off')
  const next = alertsState({
    standalone: true,
    pushSupported: true,
    permission: deps.permission(),
    subscribed: read.subscription !== null,
  })
  deps.show(next)
  if (read.subscription !== null && next === 'on') {
    await deps.save(read.subscription).catch(() => undefined)
  }
}
