// What the service worker shows for a push (spec 0005, AC-12). Pure, so the
// web tests can reach it; `sw.ts` only reads the push and shows the result.
import { PushPayloadSchema, type PushPayload } from '@solar/shared'

// Shown when a push cannot be read. iOS revokes permission after a push that
// shows nothing, so every push shows a notification (spec 0005, AC-12).
// Both languages at once: the worker reads no locale file and cannot see the
// saved choice, so the body carries the English and the Arabic line and the
// notification uses `dir: 'auto'` with no `lang` (spec 0011, AC-6).
export const FALLBACK_TITLE = 'Solar'
export const FALLBACK_BODY = [
  'Something changed on your panel. Open the app to see it.',
  'حدث تغيير في لوحك. افتح التطبيق لمعرفة التفاصيل.',
].join('\n')
export const FALLBACK_URL = '/'
export const ICON = '/pwa-192.png'

export type NotificationData = { readonly url: string }

export type Notice = {
  readonly title: string
  readonly options: NotificationOptions & { readonly renotify?: boolean }
  /** The parsed payload, or null when the fallback is shown. */
  readonly payload: PushPayload | null
}

/** Reads the push JSON; `readJson` may throw (no data, not JSON), which means the fallback. */
const readPayload = (readJson: () => unknown): PushPayload | null => {
  try {
    const parsed = PushPayloadSchema.safeParse(readJson())
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Always returns something to show, whatever the push carried. */
export const notificationFor = (readJson: () => unknown): Notice => {
  const payload = readPayload(readJson)
  if (payload === null) {
    const data: NotificationData = { url: FALLBACK_URL }
    return {
      title: FALLBACK_TITLE,
      options: { body: FALLBACK_BODY, icon: ICON, dir: 'auto', data },
      payload,
    }
  }
  const data: NotificationData = { url: payload.url }
  return {
    title: payload.title,
    options: {
      body: payload.body,
      tag: payload.tag,
      lang: payload.lang,
      dir: payload.dir,
      icon: ICON,
      // A "back to normal" with the same tag replaces the "started" one, and still alerts.
      renotify: true,
      data,
    },
    payload,
  }
}
