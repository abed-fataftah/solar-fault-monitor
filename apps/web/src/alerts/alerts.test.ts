import { describe, expect, it } from 'vitest'
import { parseWebEnv } from '@/env'
import { pollInterval, POLL_MS } from './fault-poll'
import { alertsState, checkOnOpen, subscribeBody, vapidKeyBytes } from './push-subscription'
import { isAppUrl, isNavigateMessage } from './sw-message'

const facts = {
  standalone: true,
  pushSupported: true,
  permission: 'granted',
  subscribed: true,
} as const

describe('alertsState (AC-11)', () => {
  it.each([
    [{ ...facts, standalone: false, pushSupported: false }, 'not_installed'],
    [{ ...facts, standalone: false }, 'not_installed'],
    [{ ...facts, pushSupported: false, permission: null }, 'unsupported'],
    [{ ...facts, permission: 'denied' }, 'blocked'],
    [{ ...facts, permission: 'default', subscribed: false }, 'off'],
    [{ ...facts, subscribed: false }, 'off'],
    [facts, 'on'],
  ] as const)('%o shows %s', (input, state) => {
    expect(alertsState(input)).toBe(state)
  })
})

describe('vapidKeyBytes', () => {
  it('decodes URL safe base64 without padding', () => {
    expect([...vapidKeyBytes('AQID_-8')]).toEqual([1, 2, 3, 255, 239])
  })
})

describe('subscribeBody', () => {
  const json = {
    endpoint: 'https://web.push.apple.com/abc',
    keys: { p256dh: 'p256', auth: 'auth' },
  }

  it('builds the body with the current language', () => {
    expect(subscribeBody(json, 'ar')).toEqual({
      ok: true,
      value: { ...json, locale: 'ar' },
    })
  })

  it('refuses a subscription with no keys or an unknown push host', () => {
    expect(subscribeBody({ endpoint: json.endpoint }, 'en').ok).toBe(false)
    expect(subscribeBody({ ...json, endpoint: 'https://evil.example/x' }, 'en').ok).toBe(false)
  })
})

describe('service worker messages (AC-12)', () => {
  it('accepts only the root and one alert card', () => {
    expect(isAppUrl('/')).toBe(true)
    expect(isAppUrl('/faults/12')).toBe(true)
    expect(isAppUrl('https://evil.example')).toBe(false)
    expect(isAppUrl('/faults/12?x')).toBe(false)
    expect(isAppUrl(undefined)).toBe(false)
  })

  it('recognises a navigate message', () => {
    expect(isNavigateMessage({ type: 'navigate', url: '/faults/3' })).toBe(true)
    expect(isNavigateMessage({ type: 'navigate', url: '//evil.example' })).toBe(false)
    expect(isNavigateMessage({ type: 'other', url: '/' })).toBe(false)
    expect(isNavigateMessage(null)).toBe(false)
  })
})

describe('alert card polling (AC-13)', () => {
  const open = { fault: { clearedAt: null } }
  const cleared = { fault: { clearedAt: '2026-12-03T10:05:00.000Z' } }
  const notFound = Object.assign(new Error('404'), { status: 404 })

  it('polls every 5 s while open or still loading, and stops once cleared or not found', () => {
    expect(pollInterval(open, null)).toBe(POLL_MS)
    expect(pollInterval(undefined, null)).toBe(POLL_MS)
    expect(pollInterval(undefined, new Error('timeout'))).toBe(POLL_MS)
    expect(pollInterval(cleared, null)).toBe(false)
    expect(pollInterval(undefined, notFound)).toBe(false)
  })
})

describe('parseWebEnv', () => {
  it('treats an empty API URL as unset and requires the VAPID key', () => {
    expect(parseWebEnv({ VITE_API_URL: '', VITE_VAPID_PUBLIC_KEY: 'k' })).toEqual({
      VITE_API_URL: undefined,
      VITE_VAPID_PUBLIC_KEY: 'k',
    })
    expect(() => parseWebEnv({ VITE_API_URL: '' })).toThrow(/VITE_VAPID_PUBLIC_KEY/)
  })
})

/** Runs the open check with a granted permission; returns what it showed and posted. */
const runOpenCheck = async (deps: {
  readonly read: () => Promise<string | null>
  readonly save?: (s: string) => Promise<void>
}) => {
  const shown: string[] = []
  const saved: string[] = []
  await checkOnOpen({
    read: deps.read,
    save: deps.save ?? (async (s) => void saved.push(s)),
    permission: () => 'granted',
    show: (state) => void shown.push(state),
  })
  return { shown, saved }
}

describe('checkOnOpen (AC-11)', () => {
  it('shows on and posts the subscription again', async () => {
    const { shown, saved } = await runOpenCheck({ read: async () => 'sub' })
    expect(shown).toEqual(['on'])
    expect(saved).toEqual(['sub'])
  })

  it('stays on when the re-post fails (server asleep), since the subscription still exists', async () => {
    const { shown } = await runOpenCheck({
      read: async () => 'sub',
      save: () => Promise.reject(new Error('503')),
    })
    // The whole list, so even a brief flip to off and back is caught.
    expect(shown).toEqual(['on'])
  })

  it('shows off with no subscription, and posts nothing', async () => {
    const { shown, saved } = await runOpenCheck({ read: async () => null })
    expect(shown).toEqual(['off'])
    expect(saved).toEqual([])
  })

  it('falls back to off when the browser read fails', async () => {
    const { shown } = await runOpenCheck({ read: () => Promise.reject(new Error('no sw')) })
    expect(shown).toEqual(['off'])
  })
})
