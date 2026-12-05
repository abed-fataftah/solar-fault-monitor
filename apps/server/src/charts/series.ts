// Pure pieces of `GET /api/readings/series` (spec 0013): the window, the row
// to point mapping with its rounding, and the fault selection. The database
// edge lives in series-query.ts; the in memory store reuses `bucketRows`.
import {
  CHART_RANGE_SPEC,
  SERIES_FAULT_LIMIT,
  UNIT_DECIMALS,
  bucketStart,
  roundTo,
  snapFrom,
  wattage,
  type ChartRange,
  type FaultDto,
  type ReadingSeries,
  type SeriesPoint,
  type Stat,
} from '@solar/shared'

export type SeriesWindow = { readonly from: Date; readonly to: Date; readonly bucketS: number }

/** `to` is the server clock; `from` is snapped up to a whole bucket (AC-1). */
export const seriesWindow = (range: ChartRange, now: Date): SeriesWindow => ({
  from: new Date(snapFrom(now.getTime(), range)),
  to: now,
  bucketS: CHART_RANGE_SPEC[range].bucketS,
})

type StatColumns<P extends string> = {
  readonly [K in `${P}Avg` | `${P}Min` | `${P}Max`]: number
}

/** One aggregated bucket, as the bucket query returns it. */
export type BucketRow = {
  readonly t: Date
  readonly n: number
  readonly darkShare: number
} & StatColumns<'v'> &
  StatColumns<'w'> &
  StatColumns<'temp'> &
  StatColumns<'light'>

/** Light charts at 1 decimal (decided in spec 0013); the rest use `UNIT_DECIMALS`. */
const LIGHT_DECIMALS = 1

const stat = (avg: number, min: number, max: number, decimals: number): Stat => ({
  avg: roundTo(avg, decimals),
  min: roundTo(min, decimals),
  max: roundTo(max, decimals),
})

export const toSeriesPoint = (row: BucketRow): SeriesPoint => ({
  t: row.t.toISOString(),
  n: row.n,
  voltageV: stat(row.vAvg, row.vMin, row.vMax, UNIT_DECIMALS.V),
  wattageW: stat(row.wAvg, row.wMin, row.wMax, UNIT_DECIMALS.W),
  tempC: stat(row.tempAvg, row.tempMin, row.tempMax, UNIT_DECIMALS['°C']),
  lightPct: stat(row.lightAvg, row.lightMin, row.lightMax, LIGHT_DECIMALS),
  darkShare: roundTo(row.darkShare, 2),
})

/**
 * Picks at most `SERIES_FAULT_LIMIT` faults: every open one, then the newest
 * cleared by `openedAt` (AC-2). `ordered` must already be open first, then
 * `openedAt` descending, with up to one extra row to detect truncation.
 */
export const selectSeriesFaults = (
  ordered: readonly FaultDto[],
): { readonly faults: readonly FaultDto[]; readonly truncated: boolean } => ({
  faults: ordered
    .slice(0, SERIES_FAULT_LIMIT)
    .toSorted((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt) || a.id - b.id),
  truncated: ordered.length > SERIES_FAULT_LIMIT,
})

/** Open faults first, then the newest by `openedAt`: the fault query's order, in JS. */
export const seriesFaultOrder = (a: FaultDto, b: FaultDto): number =>
  Number(a.clearedAt !== null) - Number(b.clearedAt !== null) ||
  Date.parse(b.openedAt) - Date.parse(a.openedAt) ||
  b.id - a.id

/** True when a fault overlaps `[from, to]` (AC-2). */
export const faultInWindow = (fault: FaultDto, window: SeriesWindow): boolean =>
  Date.parse(fault.openedAt) <= window.to.getTime() &&
  (fault.clearedAt === null || Date.parse(fault.clearedAt) >= window.from.getTime())

export const toReadingSeries = (input: {
  readonly range: ChartRange
  readonly window: SeriesWindow
  readonly rows: readonly BucketRow[]
  readonly orderedFaults: readonly FaultDto[]
}): ReadingSeries => {
  const { faults, truncated } = selectSeriesFaults(input.orderedFaults)
  return {
    range: input.range,
    bucketS: input.window.bucketS,
    from: input.window.from.toISOString(),
    to: input.window.to.toISOString(),
    points: input.rows.map(toSeriesPoint),
    faults: [...faults],
    faultsTruncated: truncated,
  }
}

/** The fields of a stored reading the buckets read. */
export type SeriesReading = {
  readonly receivedAt: Date
  readonly voltageV: number
  readonly currentA: number
  readonly tempC: number
  readonly lightPct: number
  readonly dark: boolean
}

const statOf = (values: readonly number[]) => ({
  avg: values.reduce((sum, value) => sum + value, 0) / values.length,
  min: Math.min(...values),
  max: Math.max(...values),
})

/**
 * The bucket query in JS, for the in memory store and tests: the same window
 * filter (inclusive both ends), epoch aligned buckets, and wattage per reading.
 */
export const bucketRows = (
  readings: readonly SeriesReading[],
  window: SeriesWindow,
): readonly BucketRow[] => {
  const inWindow = readings.filter(
    (r) =>
      r.receivedAt.getTime() >= window.from.getTime() &&
      r.receivedAt.getTime() <= window.to.getTime(),
  )
  const groups = inWindow.reduce<ReadonlyMap<number, readonly SeriesReading[]>>((acc, r) => {
    const t = bucketStart(r.receivedAt.getTime(), window.bucketS)
    return new Map(acc).set(t, [...(acc.get(t) ?? []), r])
  }, new Map())
  return [...groups.entries()]
    .toSorted(([a], [b]) => a - b)
    .map(([t, group]) => {
      const v = statOf(group.map((r) => r.voltageV))
      const w = statOf(group.map((r) => wattage(r.voltageV, r.currentA)))
      const temp = statOf(group.map((r) => r.tempC))
      const light = statOf(group.map((r) => r.lightPct))
      return {
        t: new Date(t),
        n: group.length,
        darkShare: group.filter((r) => r.dark).length / group.length,
        vAvg: v.avg,
        vMin: v.min,
        vMax: v.max,
        wAvg: w.avg,
        wMin: w.min,
        wMax: w.max,
        tempAvg: temp.avg,
        tempMin: temp.min,
        tempMax: temp.max,
        lightAvg: light.avg,
        lightMin: light.min,
        lightMax: light.max,
      }
    })
}
