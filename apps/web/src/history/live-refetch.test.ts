import type { FaultDto, FaultPage } from '@solar/shared'
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { handleLiveEvent } from '@/live/use-live'
import { faultsQueryKey } from './history-query'

// Spec 0010, AC-7: each fault event refetches History, even before the live
// snapshot has loaded (the early return in the stream handler).

const fault: FaultDto = {
  id: 7,
  type: 'overheat',
  demo: true,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 52,
  limitValue: 50,
  worstValue: 55,
  detectedAt: '2026-12-04T10:00:00.000Z',
  openedAt: '2026-12-04T10:00:00.000Z',
  pushSentAt: null,
  clearedAt: null,
}

const withHistory = () => {
  const client = new QueryClient()
  const page: FaultPage = { items: [], nextCursor: null }
  client.setQueryData(faultsQueryKey(true), { pages: [page], pageParams: [undefined] })
  client.setQueryData(faultsQueryKey(false), { pages: [page], pageParams: [undefined] })
  const stale = (showDemo: boolean) =>
    client.getQueryState(faultsQueryKey(showDemo))?.isInvalidated ?? false
  return { client, stale }
}

describe('handleLiveEvent and History (AC-7)', () => {
  it('invalidates every History query on a fault event while the snapshot is still loading', () => {
    const { client, stale } = withHistory()
    const opened: FaultDto[] = []
    handleLiveEvent(client, { event: 'fault', data: fault }, (f) => opened.push(f))
    expect(stale(true)).toBe(true)
    expect(stale(false)).toBe(true)
    // No snapshot yet, so nothing is announced.
    expect(opened).toEqual([])
  })

  it('leaves History alone on a ping', () => {
    const { client, stale } = withHistory()
    handleLiveEvent(client, { event: 'ping', data: {} }, () => undefined)
    expect(stale(true)).toBe(false)
  })
})
