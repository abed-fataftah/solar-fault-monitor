import type { PushPayload } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { FALLBACK_BODY, FALLBACK_TITLE, FALLBACK_URL, notificationFor } from './sw-notification'

const payload: PushPayload = {
  title: 'Overheating',
  body: 'The panel is at 51 °C (limit 50 °C).',
  tag: 'overheat',
  url: '/faults/7',
  lang: 'en',
  dir: 'ltr',
  faultId: 7,
  event: 'started',
}

/** What `event.data.json()` does with data that is not JSON. */
const notJson = (): never => {
  throw new SyntaxError('Unexpected token')
}

/** The fallback notice, as every unreadable push must show it. */
const FALLBACK = {
  title: FALLBACK_TITLE,
  options: { body: FALLBACK_BODY, icon: '/pwa-192.png', dir: 'auto', data: { url: FALLBACK_URL } },
  payload: null,
}

describe('notificationFor (AC-12: every push shows something)', () => {
  it('shows a valid payload with its tag, language and fault url, and alerts again', () => {
    const notice = notificationFor(() => payload)
    expect(notice.title).toBe('Overheating')
    expect(notice.options).toMatchObject({
      body: payload.body,
      tag: 'overheat',
      lang: 'en',
      dir: 'ltr',
      renotify: true,
      data: { url: '/faults/7' },
    })
    expect(notice.payload).toEqual(payload)
  })

  it('shows the Arabic payload right to left', () => {
    const notice = notificationFor(() => ({
      ...payload,
      lang: 'ar',
      dir: 'rtl',
      title: 'ارتفاع الحرارة',
    }))
    expect(notice.options).toMatchObject({ lang: 'ar', dir: 'rtl' })
  })

  it('falls back when the push has no data', () => {
    expect(notificationFor(() => undefined)).toEqual(FALLBACK)
  })

  it('falls back when the data is not JSON (the read throws)', () => {
    expect(notificationFor(notJson)).toEqual(FALLBACK)
  })

  it('falls back when the payload misses a field', () => {
    const { title: _title, ...noTitle } = payload
    expect(notificationFor(() => noTitle)).toEqual(FALLBACK)
  })

  it('falls back when the url is not an alert card, so a click never leaves the app', () => {
    expect(notificationFor(() => ({ ...payload, url: 'https://evil.example/' }))).toEqual(FALLBACK)
    expect(notificationFor(() => ({ ...payload, url: '/faults/7/../../x' }))).toEqual(FALLBACK)
  })

  it('falls back for an unknown fault type', () => {
    expect(notificationFor(() => ({ ...payload, tag: 'meteor' }))).toEqual(FALLBACK)
  })
})
