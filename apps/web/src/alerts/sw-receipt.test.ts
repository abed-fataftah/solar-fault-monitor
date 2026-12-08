import type { PushPayload } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { receiptBody, sendReceipt } from './sw-receipt'

const payload: PushPayload = {
  title: 'Junction box is overheating',
  body: '55.0 °C',
  tag: 'overheat',
  url: '/faults/7',
  lang: 'en',
  dir: 'ltr',
  faultId: 7,
  event: 'started',
}
const ENDPOINT = 'https://web.push.apple.com/abc'

const recorder = () => {
  const calls: { url: string; init: RequestInit | undefined }[] = []
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return new Response(null, { status: 204 })
  }) as typeof fetch
  return { calls, fetcher }
}

describe('push receipt (spec 0012, AC-10)', () => {
  it('posts faultId, event and its own endpoint once, with a timeout', async () => {
    const { calls, fetcher } = recorder()
    await sendReceipt('https://api.example', payload, async () => ENDPOINT, fetcher)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('https://api.example/api/push/receipts')
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      faultId: 7,
      event: 'started',
      endpoint: ENDPOINT,
    })
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('sends nothing for a payload without faultId or event, or a fallback', async () => {
    const { calls, fetcher } = recorder()
    const { faultId: _f, ...noFault } = payload
    const { event: _e, ...noEvent } = payload
    await sendReceipt('', noFault, async () => ENDPOINT, fetcher)
    await sendReceipt('', noEvent, async () => ENDPOINT, fetcher)
    await sendReceipt('', null, async () => ENDPOINT, fetcher)
    await sendReceipt('', payload, async () => undefined, fetcher)
    expect(calls).toEqual([])
    expect(receiptBody(payload, undefined)).toBeNull()
  })

  it('swallows a network failure', async () => {
    const failing = (async () => {
      throw new TypeError('offline')
    }) as typeof fetch
    await expect(sendReceipt('', payload, async () => ENDPOINT, failing)).resolves.toBeUndefined()
  })
})
