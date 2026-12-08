// The Charts data edge (spec 0013, AC-4, AC-9, AC-11): one TanStack query per
// range over `GET /api/readings/series`, and the remembered range. The 1 h
// entry is kept fresh by the stream (`handleLiveEvent` folds readings into it).
import { ReadingSeriesSchema, seriesPath, type ChartRange } from '@solar/shared'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { getJson, shouldRetry } from '@/api'
import { WAKE_TIMEOUT_MS } from '@/alerts/fault-poll'
import { readRange, writeRange } from './range-store'
import type { CachedSeries } from './series-model'

export const SERIES_QUERY_ROOT = ['series'] as const
export const seriesQueryKey = (range: ChartRange) => [...SERIES_QUERY_ROOT, range] as const

const REFRESH_MS = 60_000

const storage = (): Storage | null => {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const useChartRange = () => {
  const [range, setRangeState] = useState<ChartRange>(() => readRange(storage()))
  const setRange = (next: ChartRange) => {
    setRangeState(next)
    writeRange(next, storage())
  }
  return [range, setRange] as const
}

export const useSeries = (range: ChartRange) => {
  const live = range === '1h'
  return useQuery<CachedSeries>({
    queryKey: seriesQueryKey(range),
    queryFn: ({ signal }) =>
      getJson(
        seriesPath(range),
        ReadingSeriesSchema,
        // The free server may be asleep, so give it time to wake up.
        AbortSignal.any([signal, AbortSignal.timeout(WAKE_TIMEOUT_MS)]),
      ),
    // 1 h follows the stream; the longer ranges refresh every minute while shown.
    staleTime: live ? Number.POSITIVE_INFINITY : REFRESH_MS,
    refetchInterval: live ? false : REFRESH_MS,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  })
}
