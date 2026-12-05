// The History data edge (spec 0010): one paged TanStack query over `GET /api/faults`,
// refetched only when `useLive` invalidates `['faults']` (AC-7), plus the
// remembered demo switch (AC-6).
import { FaultPageSchema } from '@solar/shared'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { getJson } from '@/api'
import { WAKE_TIMEOUT_MS } from '@/alerts/fault-poll'
import { flattenPages } from './history-model'
import {
  faultsPath,
  faultsQueryKey,
  readShowDemo,
  shouldRetry,
  writeShowDemo,
} from './history-query'

const storage = (): Storage | null => {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const useHistory = () => {
  const [showDemo, setShowDemoState] = useState(() => {
    const store = storage()
    return store === null ? true : readShowDemo(store)
  })

  const setShowDemo = (next: boolean) => {
    setShowDemoState(next)
    const store = storage()
    if (store !== null) writeShowDemo(next, store)
  }

  const query = useInfiniteQuery({
    queryKey: faultsQueryKey(showDemo),
    queryFn: ({ pageParam, signal }) =>
      getJson(
        faultsPath(showDemo, pageParam),
        FaultPageSchema,
        // The free server may be asleep, so give it time to wake up.
        AbortSignal.any([signal, AbortSignal.timeout(WAKE_TIMEOUT_MS)]),
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Only the stream's invalidations refetch it.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  })

  const faults = query.data === undefined ? null : flattenPages(query.data.pages)
  return { query, faults, showDemo, setShowDemo } as const
}
