// The alerts switch's browser edge (spec 0005, AC-11): reads the push state,
// subscribes inside the tap, unsubscribes, and posts the subscription again on
// every open and every language change while it is on.
import { API_ROUTES } from '@solar/shared'
import { useCallback, useEffect, useState } from 'react'
import { postJson } from '@/api'
import { env } from '@/env'
import { currentLocale, i18n } from '@/i18n'
import {
  alertsState,
  checkOnOpen,
  failureReason,
  subscribeBody,
  vapidKeyBytes,
  withTimeout,
  type AlertsState,
} from './push-subscription'

const isStandalone = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { readonly standalone?: boolean }).standalone === true

const hasPush = (): boolean =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** How long one push step may take on the phone before the switch gives up. */
const STEP_TIMEOUT_MS = 15_000

const currentSubscription = async (): Promise<PushSubscription | null> => {
  const registration = await withTimeout(
    navigator.serviceWorker.getRegistration(),
    STEP_TIMEOUT_MS,
    'service worker',
  )
  return (
    (await withTimeout(
      registration?.pushManager.getSubscription() ?? Promise.resolve(null),
      STEP_TIMEOUT_MS,
      'read subscription',
    )) ?? null
  )
}

/** Sends the subscription to the server with the current language. */
const saveSubscription = async (subscription: PushSubscription): Promise<void> => {
  const body = subscribeBody(subscription.toJSON(), currentLocale())
  if (!body.ok) throw new Error(`push subscription rejected: ${body.error}`)
  await withTimeout(postJson(API_ROUTES.pushSubscribe, body.value), STEP_TIMEOUT_MS, 'server')
}

export type Alerts = {
  readonly state: AlertsState
  /** Call straight from the tap: iOS asks for permission only inside a user gesture. */
  readonly setOn: (on: boolean) => void
  /** True after a failed turn on or off, until the toast is dismissed. */
  readonly failed: boolean
  /** Why the last turn on or off failed (shown under the switch), or null. */
  readonly reason: string | null
  readonly dismissFailure: () => void
}

export const useAlerts = (): Alerts => {
  const [state, setState] = useState<AlertsState>(() => {
    const quick = alertsState({
      standalone: isStandalone(),
      pushSupported: hasPush(),
      permission: hasPush() ? Notification.permission : null,
      subscribed: false,
    })
    // Only an "off" here might really be "on": check the browser's subscription first.
    return quick === 'off' ? 'busy' : quick
  })
  const [failed, setFailed] = useState(false)
  const [reason, setReason] = useState<string | null>(null)

  // On open: read the real subscription, and post it again while subscribed.
  // The same conditions that made the first state "busy", read from the browser.
  useEffect(() => {
    if (!isStandalone() || !hasPush() || Notification.permission === 'denied') return
    const cancelled = { value: false }
    void checkOnOpen({
      read: currentSubscription,
      save: saveSubscription,
      permission: () => Notification.permission,
      show: (next) => {
        if (!cancelled.value) setState(next)
      },
    })
    return () => {
      cancelled.value = true
    }
  }, [])

  // The push text follows the subscription's language, so tell the server on a switch.
  useEffect(() => {
    if (state !== 'on') return
    const onLanguage = () => {
      void currentSubscription()
        .then((subscription) =>
          subscription === null ? undefined : saveSubscription(subscription),
        )
        .catch(() => setFailed(true))
    }
    i18n.on('languageChanged', onLanguage)
    return () => i18n.off('languageChanged', onLanguage)
  }, [state])

  const turnOn = useCallback(async (): Promise<void> => {
    // First await in the tap handler: the permission prompt needs the gesture.
    const permission = await Notification.requestPermission()
    if (permission === 'denied') return setState('blocked')
    // "default": the phone showed no question or it was dismissed. Say so, never fail silently.
    if (permission !== 'granted') throw new Error(`permission ${permission}`)
    setState('busy')
    const registration = await withTimeout(
      navigator.serviceWorker.ready,
      STEP_TIMEOUT_MS,
      'service worker',
    )
    const subscription =
      (await withTimeout(
        registration.pushManager.getSubscription(),
        STEP_TIMEOUT_MS,
        'read subscription',
      )) ??
      (await withTimeout(
        registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKeyBytes(env.VITE_VAPID_PUBLIC_KEY),
        }),
        STEP_TIMEOUT_MS,
        'subscribe',
      ))
    await saveSubscription(subscription)
    setReason(null)
    setState('on')
  }, [])

  const turnOff = useCallback(async (): Promise<void> => {
    setState('busy')
    const subscription = await currentSubscription()
    if (subscription !== null) {
      const { endpoint } = subscription
      await subscription.unsubscribe()
      // Best effort: if this fails, the next push gets a 410 and the server drops the row.
      await postJson(API_ROUTES.pushUnsubscribe, { endpoint }).catch(() => undefined)
    }
    setState('off')
  }, [])

  const setOn = useCallback(
    (on: boolean) => {
      const previous = state
      void (on ? turnOn() : turnOff()).catch((error: unknown) => {
        console.error('alerts switch failed', error)
        setReason(failureReason(error))
        setFailed(true)
        setState(on ? 'off' : previous)
      })
    },
    [state, turnOn, turnOff],
  )

  return { state, setOn, failed, reason, dismissFailure: () => setFailed(false) }
}
