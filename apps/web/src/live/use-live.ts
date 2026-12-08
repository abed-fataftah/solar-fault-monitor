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
import { foldReading, type CachedSeries } from '@/charts/series-model'
import { SERIES_QUERY_ROOT, seriesQueryKey } from '@/charts/use-series'
import { FAULTS_QUERY_ROOT } from '@/history/history-query'
import { LIMITS_QUERY_KEY } from '@/limits/use-limits'
import { applyLiveEvent, type LinkState } from './live-model'
import { startLiveStream } from './live-stream'

export const LIVE_QUERY_KEY = ['live'] as const

/** A fault that is open now and was not open before this event. */
const newlyOpened = (before: LiveSnapshot | undefined, fault: FaultDto): boolean =>
  fault.clearedAt === null && !(before?.openFaults.some((f) => f.id === fault.id) ?? false)

/**
 * One stream event into the cache. A `fault` event first refetches History
 * (spec 0010, AC-7) and the charts (spec 0013, AC-9), and a `reading` folds
 * into the 1 h chart, all ahead of the wait for the snapshot, so no event is
 * lost while the snapshot loads.
 */
export const handleLiveEvent = (
  queryClient: QueryClient,
  event: SseEvent,
  onFaultOpened: (fault: FaultDto) => void,
): void => {
  // A ping only feeds the watchdog; it never touches the cache.
  if (event.event === 'ping') return
  // A save on any phone: the limits screen takes it (spec 0014, AC-13).
  if (event.event === 'limits') {
    queryClient.setQueryData(LIMITS_QUERY_KEY, event.data)
    return
  }
  if (event.event === 'fault') {
    void queryClient.invalidateQueries({ queryKey: FAULTS_QUERY_ROOT })
    // Every cached chart range refetches its fault bands when shown (spec 0013, AC-9).
    void queryClient.invalidateQueries({ queryKey: SERIES_QUERY_ROOT })
  }
  // The 1 h chart moves with the stream, also before the snapshot has loaded.
  if (event.event === 'reading') {
    const series = queryClient.getQueryData<CachedSeries>(seriesQueryKey('1h'))
    if (series !== undefined) {
      queryClient.setQueryData<CachedSeries>(seriesQueryKey('1h'), foldReading(series, event.data))
    }
  }
  const before = queryClient.getQueryData<LiveSnapshot>(LIVE_QUERY_KEY)
  if (before === undefined) return
  queryClient.setQueryData<LiveSnapshot>(LIVE_QUERY_KEY, applyLiveEvent(before, event))
  if (event.event === 'fault' && newlyOpened(before, event.data)) onFaultOpened(event.data)
}

/** A `board` event that turns `online` from false to true (an unknown before is the page load). */
export const cameOnline = (before: LiveSnapshot | undefined, event: SseEvent): boolean =>
  event.event === 'board' && event.data.online && before !== undefined && !before.board.online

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

  // When the app last saw the board come online; the page load counts (spec
  // 0014, AC-11), so a board that just reconnected gets its full 2 minutes.
  const [onlineSince, setOnlineSince] = useState(() => Date.now())

  useEffect(() => {
    const refetch = () => {
      void queryClient.invalidateQueries({ queryKey: LIVE_QUERY_KEY })
      // Events may have been missed, so History reloads too (spec 0010, AC-7).
      void queryClient.invalidateQueries({ queryKey: FAULTS_QUERY_ROOT })
      // The 1 h fold missed readings too, so every chart range reloads (spec 0013, AC-9).
      void queryClient.invalidateQueries({ queryKey: SERIES_QUERY_ROOT })
      // A save may have been missed too (spec 0014, AC-13).
      void queryClient.invalidateQueries({ queryKey: LIMITS_QUERY_KEY })
    }
    const stream = startLiveStream({
      open: () => new EventSource(`${API_URL}${API_ROUTES.stream}`),
      now: Date.now,
      onEvent: (event) => {
        if (cameOnline(queryClient.getQueryData<LiveSnapshot>(LIVE_QUERY_KEY), event)) {
          setOnlineSince(Date.now())
        }
        handleLiveEvent(queryClient, event, opened)
      },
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

  return { query, link, onlineSince } as const
}

/**
 * The current time, ticking every `intervalMs` only while `active`: each
 * second for the offline count, every 15 s for the 1 h chart (spec 0013, AC-9).
 */
export const useNow = (active: boolean, intervalMs = 1000): number => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [active, intervalMs])
  return now
}
