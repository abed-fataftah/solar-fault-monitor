/// <reference lib="webworker" />
import { PushPayloadSchema } from '@solar/shared'
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { isAppUrl, type NavigateMessage } from './alerts/sw-message'
import { sendReceipt } from './alerts/sw-receipt'
import { API_URL } from './api'

declare const self: ServiceWorkerGlobalScope

// New versions take over right away, so installed phones never run an old app.
self.skipWaiting()
clientsClaim()

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// Shown when a push cannot be read. iOS revokes permission after a push that
// shows nothing, so every push shows a notification (spec 0005, AC-12).
// Both languages at once: the worker reads no locale file and cannot see the
// saved choice, so the body carries the English and the Arabic line and the
// notification uses `dir: 'auto'` with no `lang` (spec 0011, AC-6).
const FALLBACK_TITLE = 'Solar'
const FALLBACK_BODY = [
  'Something changed on your panel. Open the app to see it.',
  'حدث تغيير في لوحك. افتح التطبيق لمعرفة التفاصيل.',
].join('\n')
const FALLBACK_URL = '/'
const ICON = '/pwa-192.png'

type NotificationData = { readonly url: string }

const readPayload = (event: PushEvent) => {
  try {
    const parsed = PushPayloadSchema.safeParse(event.data?.json())
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event)
  const data: NotificationData = { url: payload?.url ?? FALLBACK_URL }
  const options: NotificationOptions & { renotify?: boolean } =
    payload === null
      ? { body: FALLBACK_BODY, icon: ICON, dir: 'auto', data }
      : {
          body: payload.body,
          tag: payload.tag,
          lang: payload.lang,
          dir: payload.dir,
          icon: ICON,
          // A "back to normal" with the same tag replaces the "started" one, and still alerts.
          renotify: true,
          data,
        }
  // The receipt goes after the notification shows, inside the same waitUntil (spec 0012, AC-10).
  event.waitUntil(
    self.registration.showNotification(payload?.title ?? FALLBACK_TITLE, options).then(() =>
      sendReceipt(API_URL, payload, async () => {
        const subscription = await self.registration.pushManager.getSubscription()
        return subscription?.endpoint
      }),
    ),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data as Partial<NotificationData> | null)?.url
  const url = isAppUrl(target) ? target : FALLBACK_URL

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0]
      if (open === undefined) {
        await self.clients.openWindow(url)
        return
      }
      const focused = await open.focus()
      const message: NavigateMessage = { type: 'navigate', url }
      // A worker Client's postMessage has no targetOrigin: it only reaches our own window.
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      focused.postMessage(message)
    }),
  )
})
