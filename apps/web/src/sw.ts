/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { isAppUrl, type NavigateMessage } from './alerts/sw-message'
import { FALLBACK_URL, notificationFor, type NotificationData } from './alerts/sw-notification'
import { sendReceipt } from './alerts/sw-receipt'
import { API_URL } from './api'

declare const self: ServiceWorkerGlobalScope

// New versions take over right away, so installed phones never run an old app.
self.skipWaiting()
clientsClaim()

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

self.addEventListener('push', (event) => {
  // Every push shows something, even with no data or bad JSON (spec 0005, AC-12).
  const { title, options, payload } = notificationFor(() => event.data?.json())
  // The receipt goes after the notification shows, inside the same waitUntil (spec 0012, AC-10).
  event.waitUntil(
    self.registration.showNotification(title, options).then(() =>
      sendReceipt(API_URL, payload, async () => {
        const subscription = await self.registration.pushManager.getSubscription()
        return subscription?.endpoint
      }),
    ),
  )
})

/** Focuses an open window and tells it where to go; false when that fails. */
const focusAndNavigate = async (open: WindowClient, url: string): Promise<boolean> => {
  try {
    const focused = await open.focus()
    const message: NavigateMessage = { type: 'navigate', url }
    // A worker Client's postMessage has no targetOrigin: it only reaches our own window.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    focused.postMessage(message)
    return true
  } catch {
    return false
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data as Partial<NotificationData> | null)?.url
  const url = isAppUrl(target) ? target : FALLBACK_URL

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      // Prefer a window the owner can see; a hidden one may refuse focus.
      const open = windows.find((w) => w.visibilityState === 'visible') ?? windows[0]
      if (open !== undefined && (await focusAndNavigate(open, url))) return
      await self.clients.openWindow(url)
    }),
  )
})
