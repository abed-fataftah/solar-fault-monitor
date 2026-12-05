// The Live data edge (spec 0001, 0006): the snapshot in TanStack Query, the SSE
// stream writing into that same cache entry, a refetch whenever events may have
// been missed (stream reconnect, app back in front), and the link state beside it.
import {
  API_ROUTES,
  LiveSnapshotSchema,
  type FaultDto,
  type LiveSnapshot,
  type SseEvent,
} from '@solar/shared'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useState } from 'react'
import { API_URL, getJson } from '@/api'
import { WAKE_TIMEOUT_MS } from '@/alerts/fault-poll'
import { FAULTS_QUERY_ROOT } from '@/history/history-query'
import { applyLiveEvent, type LinkState } from './live-model'
import { startLiveStream } from './live-stream'

export const LIVE_QUERY_KEY = ['live'] as const

/** A fault that is open now and was not open before this event. */
const newlyOpened = (before: LiveSnapshot | undefined, fault: FaultDto): boolean =>
  fault.clearedAt === null && !(before?.openFaults.some((f) => f.id === fault.id) ?? false)

/**
 * One stream event into the cache. A `fault` event first refetches History
 * (spec 0010, AC-7), ahead of the wait for the snapshot, so no event is lost
 * while the snapshot loads; History follows the server, never a patched cache.
 */
export const handleLiveEvent = (
  queryClient: QueryClient,
  event: SseEvent,
  onFaultOpened: (fault: FaultDto) => void,
): void => {
  // A ping only feeds the watchdog; it never touches the cache.
  if (event.event === 'ping') return
  if (event.event === 'fault') void queryClient.invalidateQueries({ queryKey: FAULTS_QUERY_ROOT })
  const before = queryClient.getQueryData<LiveSnapshot>(LIVE_QUERY_KEY)
  if (before === undefined) return
  queryClient.setQueryData<LiveSnapshot>(LIVE_QUERY_KEY, applyLiveEvent(before, event))
  if (event.event === 'fault' && newlyOpened(before, event.data)) onFaultOpened(event.data)
}

export const useLive = (onFaultOpened: (fault: FaultDto) => void) => {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: LIVE_QUERY_KEY,
    queryFn: ({ signal }) =>
      getJson(
        API_ROUTES.latest,
        LiveSnapshotSchema,
        // The free server may be asleep, so give it time to wake up.
        AbortSignal.any([signal, AbortSignal.timeout(WAKE_TIMEOUT_MS)]),
      ),
    // The stream keeps it fresh; the refetches below are explicit.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: Number.POSITIVE_INFINITY,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 15_000),
  })

  const opened = useEffectEvent(onFaultOpened)

  const [link, setLink] = useState<LinkState>('connecting')

  useEffect(() => {
    const refetch = () => {
      void queryClient.invalidateQueries({ queryKey: LIVE_QUERY_KEY })
      // Events may have been missed, so History reloads too (spec 0010, AC-7).
      void queryClient.invalidateQueries({ queryKey: FAULTS_QUERY_ROOT })
    }
    const stream = startLiveStream({
      open: () => new EventSource(`${API_URL}${API_ROUTES.stream}`),
      now: Date.now,
      onEvent: (event) => handleLiveEvent(queryClient, event, opened),
      onLink: setLink,
      onReconnected: refetch,
    })

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      refetch()
      stream.check()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      stream.stop()
    }
  }, [queryClient])

  return { query, link } as const
}

/** The current time, ticking each second only while `active` (the offline count). */
export const useNow = (active: boolean): number => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [active])
  return now
}
