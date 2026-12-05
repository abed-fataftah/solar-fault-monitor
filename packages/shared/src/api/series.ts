// `GET /api/readings/series` (spec 0013): bucketed readings plus the faults in
// the window, for the Charts tab. Shared by the server and the app.
import { z } from 'zod'
import type { FaultType } from '../faults/faults'
import type { Limits } from '../readings/readings'
import { FaultDtoSchema } from './api'

export const CHART_RANGES = ['1h', '6h', '24h', '7d'] as const
export const ChartRangeSchema = z.enum(CHART_RANGES)
export type ChartRange = z.infer<typeof ChartRangeSchema>

/** Window length and bucket size, both in seconds (spec 0013, AC-1). At most 240 buckets each. */
export const CHART_RANGE_SPEC: Readonly<
  Record<ChartRange, { readonly rangeS: number; readonly bucketS: number }>
> = {
  '1h': { rangeS: 3_600, bucketS: 15 },
  '6h': { rangeS: 21_600, bucketS: 90 },
  '24h': { rangeS: 86_400, bucketS: 360 },
  '7d': { rangeS: 604_800, bucketS: 3_600 },
}

export const SeriesQuerySchema = z.object({ range: ChartRangeSchema })
export type SeriesQuery = z.infer<typeof SeriesQuerySchema>

export const StatSchema = z.object({ avg: z.number(), min: z.number(), max: z.number() })
export type Stat = z.infer<typeof StatSchema>

const isoTime = z.iso.datetime()

export const SeriesPointSchema = z.object({
  /** Bucket start, UTC, aligned to the Unix epoch. */
  t: isoTime,
  n: z.number().int().min(1),
  voltageV: StatSchema,
  wattageW: StatSchema,
  tempC: StatSchema,
  lightPct: StatSchema,
  /** Share of readings in the bucket with `dark` set, 0 to 1. */
  darkShare: z.number().min(0).max(1),
})
export type SeriesPoint = z.infer<typeof SeriesPointSchema>

export const ReadingSeriesSchema = z.object({
  range: ChartRangeSchema,
  bucketS: z.number().int().positive(),
  from: isoTime,
  to: isoTime,
  /** Only buckets that hold readings, oldest first. */
  points: z.array(SeriesPointSchema),
  /** Faults overlapping `[from, to]`, oldest first by `openedAt`. */
  faults: z.array(FaultDtoSchema),
  faultsTruncated: z.boolean(),
})
export type ReadingSeries = z.infer<typeof ReadingSeriesSchema>

export const SERIES_FAULT_LIMIT = 200

export const CHART_METRICS = ['voltageV', 'wattageW', 'tempC', 'lightPct'] as const
export type ChartMetric = (typeof CHART_METRICS)[number]

/** The chart a fault's band sits on; `offline` sits on all four (spec 0013, AC-6). */
export const chartOfFault = (type: FaultType): ChartMetric | 'all' => {
  switch (type) {
    case 'overheat':
      return 'tempC'
    case 'low_output':
      return 'wattageW'
    case 'panel_cut':
      return 'voltageV'
    case 'shading':
      return 'lightPct'
    case 'offline':
      return 'all'
    default: {
      const unhandled: never = type
      throw new Error(`Unhandled fault type: ${String(unhandled)}`)
    }
  }
}

/** The board limit drawn as each chart's dashed line (spec 0013, AC-7). */
export const CHART_LIMIT_KEY: Readonly<Record<ChartMetric, keyof Limits>> = {
  voltageV: 'pc',
  wattageW: 'lo',
  tempC: 'ot',
  lightPct: 'sh',
}

/**
 * The window's start: `to` minus the range, rounded up to the next bucket
 * boundary from the Unix epoch, so the first bucket is always whole. The
 * server and the app's live fold share this (spec 0013, AC-1, AC-9).
 */
export const snapFrom = (toMs: number, range: ChartRange): number => {
  const { rangeS, bucketS } = CHART_RANGE_SPEC[range]
  const bucketMs = bucketS * 1000
  return Math.ceil((toMs - rangeS * 1000) / bucketMs) * bucketMs
}

/** The epoch aligned start of the bucket holding `ms`. */
export const bucketStart = (ms: number, bucketS: number): number =>
  Math.floor(ms / (bucketS * 1000)) * bucketS * 1000

export const seriesPath = (range: ChartRange): string =>
  `/api/readings/series?range=${encodeURIComponent(range)}`
