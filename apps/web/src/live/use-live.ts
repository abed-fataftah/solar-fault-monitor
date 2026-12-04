// The Live data edge (spec 0001, 0006): the snapshot in TanStack Query, the SSE
// stream writing into that same cache entry, and a refetch whenever events may
// have been missed (stream reconnect, app back in front).
import {
  API_ROUTES,
  LiveSnapshotSchema,
  SseEventSchema,
  type FaultDto,
  type LiveSnapshot,
  type SseEventName,
} from '@solar/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useState } from 'react'
import { API_URL, getJson } from '@/api'
import { WAKE_TIMEOUT_MS } from '@/alerts/fault-poll'
import { applyLiveEvent } from './live-model'

export const LIVE_QUERY_KEY = ['live'] as const

const EVENT_NAMES: readonly SseEventName[] = ['reading', 'fault', 'board']

/** Wait before reopening a stream the server answered with an error. */
const STREAM_RETRY_MS = 5000

/** A fault that is open now and was not open before this event. */
const newlyOpened = (before: LiveSnapshot | undefined, fault: FaultDto): boolean =>
  fault.clearedAt === null && !(before?.openFaults.some((f) => f.id === fault.id) ?? false)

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

  useEffect(() => {
    const refetch = () => void queryClient.invalidateQueries({ queryKey: LIVE_QUERY_KEY })
    const state: {
      dropped: boolean
      source: EventSource | null
      retry: ReturnType<typeof setTimeout> | null
    } = { dropped: false, source: null, retry: null }

    const onEvent = (message: MessageEvent<string>) => {
      const parsed = SseEventSchema.safeParse({
        event: message.type,
        data: (() => {
          try {
            return JSON.parse(message.data) as unknown
          } catch {
            return null
          }
        })(),
      })
      // A bad event is dropped; the next refetch puts the screen right.
      if (!parsed.success) return
      const event = parsed.data
      const before = queryClient.getQueryData<LiveSnapshot>(LIVE_QUERY_KEY)
      if (before === undefined) return
      queryClient.setQueryData<LiveSnapshot>(LIVE_QUERY_KEY, applyLiveEvent(before, event))
      if (event.event === 'fault' && newlyOpened(before, event.data)) opened(event.data)
    }

    const connect = () => {
      state.retry = null
      const source = new EventSource(`${API_URL}${API_ROUTES.stream}`)
      state.source = source
      for (const name of EVENT_NAMES) source.addEventListener(name, onEvent)
      // There is no replay, so refetch the snapshot once the stream is back.
      source.addEventListener('error', () => {
        state.dropped = true
        // A network drop reconnects on its own; an error answer (a waking
        // server's 502, the client cap's 503) closes it for good, so reopen.
        if (source.readyState === EventSource.CLOSED && state.retry === null) {
          state.retry = setTimeout(connect, STREAM_RETRY_MS)
        }
      })
      source.addEventListener('open', () => {
        if (!state.dropped) return
        state.dropped = false
        refetch()
      })
    }
    connect()

    const onVisible = () => {
      if (document.visibilityState === 'visible') refetch()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      if (state.retry !== null) clearTimeout(state.retry)
      state.source?.close()
    }
  }, [queryClient])

  return query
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
