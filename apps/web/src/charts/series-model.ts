// The Charts tab's plain logic (spec 0013): the live fold into the 1 h series,
// gaps, y domains, ticks, fault bands, night runs and the crosshair's nearest
// point. No React, no DOM: every function here is unit tested.
import {
  CHART_LIMIT_KEY,
  CHART_RANGE_SPEC,
  bucketStart,
  chartOfFault,
  roundTo,
  snapFrom,
  type ChartMetric,
  type ChartRange,
  type FaultDto,
  type Limits,
  type MetricUnit,
  type ReadingDto,
  type ReadingSeries,
  type SeriesPoint,
  type Stat,
} from '@solar/shared'
import { scaleLinear } from 'd3-scale'

export const METRIC_UNIT: Readonly<Record<ChartMetric, MetricUnit>> = {
  voltageV: 'V',
  wattageW: 'W',
  tempC: '°C',
  lightPct: '%',
}

/** The series' rounding (spec 0013, AC-1): `UNIT_DECIMALS`, light at 1 decimal. */
export const METRIC_DECIMALS: Readonly<Record<ChartMetric, number>> = {
  voltageV: 2,
  wattageW: 2,
  tempC: 1,
  lightPct: 1,
}

// ---- Live fold (AC-9) ------------------------------------------------------

type Sums = Readonly<Record<ChartMetric, number>>

/** Unrounded running totals for one folded point, so its average never drifts. */
export type FoldedPoint = { readonly sums: Sums; readonly dark: number }

/** The fold's side record, kept beside the 1 h series in the cache. */
export type Folded = {
  readonly lastId: number | null
  readonly points: Readonly<Record<string, FoldedPoint>>
}

/** The `['series', '1h']` cache entry: the server's series plus the fold record. */
export type CachedSeries = ReadingSeries & { readonly folded?: Folded }

const METRICS = [
  'voltageV',
  'wattageW',
  'tempC',
  'lightPct',
] as const satisfies readonly ChartMetric[]

const mapMetrics = <T>(fn: (metric: ChartMetric) => T): Record<ChartMetric, T> => ({
  voltageV: fn('voltageV'),
  wattageW: fn('wattageW'),
  tempC: fn('tempC'),
  lightPct: fn('lightPct'),
})

/** Sums for a point the server sent: its average times its count. */
const sumsOf = (point: SeriesPoint): FoldedPoint => ({
  sums: mapMetrics((metric) => point[metric].avg * point.n),
  dark: point.darkShare * point.n,
})

const grow = (stat: Stat, value: number, sum: number, n: number, decimals: number): Stat => ({
  avg: roundTo(sum / n, decimals),
  min: Math.min(stat.min, roundTo(value, decimals)),
  max: Math.max(stat.max, roundTo(value, decimals)),
})

const single = (value: number, decimals: number): Stat => {
  const rounded = roundTo(value, decimals)
  return { avg: rounded, min: rounded, max: rounded }
}

/**
 * One SSE reading into the 1 h series. A reading already folded, or older
 * than the last point's bucket, leaves the series as it is. Same bucket
 * updates the last point; a newer one appends. `to` moves to the reading and
 * `from` follows it, snapped like the server's.
 */
export const foldReading = (series: CachedSeries, reading: ReadingDto): CachedSeries => {
  const folded: Folded = series.folded ?? { lastId: null, points: {} }
  if (folded.lastId !== null && reading.id <= folded.lastId) return series

  const receivedMs = Date.parse(reading.receivedAt)
  const t = bucketStart(receivedMs, CHART_RANGE_SPEC['1h'].bucketS)
  const last = series.points.at(-1)
  const lastT = last === undefined ? null : Date.parse(last.t)
  if (lastT !== null && t < lastT) return series

  const values: Sums = mapMetrics((metric) => reading[metric])
  const sameBucket = last !== undefined && lastT === t
  const before: FoldedPoint = sameBucket
    ? (folded.points[last.t] ?? sumsOf(last))
    : { sums: mapMetrics(() => 0), dark: 0 }
  const n = sameBucket ? last.n + 1 : 1
  const after: FoldedPoint = {
    sums: mapMetrics((metric) => before.sums[metric] + values[metric]),
    dark: before.dark + (reading.dark ? 1 : 0),
  }
  const iso = new Date(t).toISOString()
  const point: SeriesPoint = {
    t: iso,
    n,
    ...mapMetrics((metric) =>
      sameBucket
        ? grow(last[metric], values[metric], after.sums[metric], n, METRIC_DECIMALS[metric])
        : single(values[metric], METRIC_DECIMALS[metric]),
    ),
    darkShare: roundTo(after.dark / n, 2),
  }

  const from = snapFrom(receivedMs, '1h')
  const points = [...(sameBucket ? series.points.slice(0, -1) : series.points), point].filter(
    (p) => Date.parse(p.t) >= from,
  )
  const kept = new Set(points.map((p) => p.t))
  return {
    ...series,
    from: new Date(from).toISOString(),
    to: reading.receivedAt,
    points,
    folded: {
      lastId: reading.id,
      points: Object.fromEntries(
        [...Object.entries(folded.points), [iso, after] as const].filter(([key]) => kept.has(key)),
      ),
    },
  }
}

// ---- Shape of the lines (AC-5) ----------------------------------------------

/** Runs of points with no gap larger than one bucket; a run of one draws as a dot. */
export const splitSegments = (
  points: readonly SeriesPoint[],
  bucketS: number,
): readonly (readonly SeriesPoint[])[] =>
  points.reduce<readonly (readonly SeriesPoint[])[]>((segments, point) => {
    const current = segments.at(-1)
    const previous = current?.at(-1)
    const joined =
      current !== undefined &&
      previous !== undefined &&
      Date.parse(point.t) - Date.parse(previous.t) <= bucketS * 1000
    return joined ? [...segments.slice(0, -1), [...current, point]] : [...segments, [point]]
  }, [])

/** The live snapshot's limit for this chart, or null when the board has not sent it. */
export const limitFor = (metric: ChartMetric, limits: Limits | null | undefined): number | null =>
  limits?.[CHART_LIMIT_KEY[metric]] ?? null

const finite = (values: readonly (number | null)[]): readonly number[] =>
  values.filter((value): value is number => value !== null && Number.isFinite(value))

const nice = (lo: number, hi: number): readonly [number, number] => {
  const [a, b] = scaleLinear().domain([lo, hi]).nice().domain()
  return [a ?? lo, b ?? hi]
}

/**
 * The y domain (AC-5, AC-7): light 0 to 100; voltage and wattage from 0 to
 * the nice `max(highest max, limit)`; temperature around the data and the
 * limit with 5 % padding, widened 1 °C each way when flat.
 */
export const yDomain = (
  metric: ChartMetric,
  points: readonly SeriesPoint[],
  limit: number | null,
): readonly [number, number] => {
  switch (metric) {
    case 'lightPct':
      return [0, 100]
    case 'voltageV':
    case 'wattageW': {
      const highs = finite([...points.map((p) => p[metric].max), limit])
      if (highs.length === 0) return [0, 1]
      const hi = Math.max(...highs)
      return hi <= 0 ? [0, 1] : nice(0, hi)
    }
    case 'tempC': {
      const lows = finite([...points.map((p) => p.tempC.min), limit])
      const highs = finite([...points.map((p) => p.tempC.max), limit])
      if (lows.length === 0 || highs.length === 0) return [0, 60]
      const lo = Math.min(...lows)
      const hi = Math.max(...highs)
      const span = hi - lo
      return span === 0 ? nice(lo - 1, hi + 1) : nice(lo - span * 0.05, hi + span * 0.05)
    }
    default: {
      const unhandled: never = metric
      throw new Error(`Unhandled metric: ${String(unhandled)}`)
    }
  }
}

/** At most 5 ticks: every second tick while there are more (AC-5). */
export const pickTicks = <T>(ticks: readonly T[]): readonly T[] =>
  ticks.length > 5 ? pickTicks(ticks.filter((_, i) => i % 2 === 0)) : ticks

// ---- The x domain (AC-5, AC-9) -----------------------------------------------

export type XDomain = readonly [number, number]

/** 1 h keeps moving: the right edge is `max(to, now)`; the other ranges sit on `[from, to]`. */
export const xDomain = (series: ReadingSeries, nowMs: number): XDomain => {
  if (series.range !== '1h') return [Date.parse(series.from), Date.parse(series.to)]
  const right = Math.max(Date.parse(series.to), nowMs)
  return [right - CHART_RANGE_SPEC['1h'].rangeS * 1000, right]
}

// ---- Fault bands (AC-6) --------------------------------------------------------

/** Every fault whose band sits on this chart, in `openedAt` order. */
export const bandsFor = (metric: ChartMetric, faults: readonly FaultDto[]): readonly FaultDto[] =>
  faults
    .filter((fault) => {
      const chart = chartOfFault(fault.type)
      return chart === 'all' || chart === metric
    })
    .toSorted((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt) || a.id - b.id)

/** The band's time span, clamped to the domain; null when it falls outside. */
export const bandSpan = (
  fault: FaultDto,
  [start, end]: XDomain,
): { readonly start: number; readonly end: number } | null => {
  const from = Math.max(Date.parse(fault.openedAt), start)
  const to = Math.min(fault.clearedAt === null ? end : Date.parse(fault.clearedAt), end)
  return to < from ? null : { start: from, end: to }
}

export const MIN_BAND_PX = 2
export const BAND_TAP_PX = 44

/** Band pixels: at least 2 px drawn, a 44 px tap area centred on it. */
export const bandPixels = (x0: number, x1: number) => {
  const width = Math.max(MIN_BAND_PX, x1 - x0)
  const mid = (x0 + x1) / 2
  const drawX = width === MIN_BAND_PX && x1 - x0 < MIN_BAND_PX ? mid - MIN_BAND_PX / 2 : x0
  const tapWidth = Math.max(BAND_TAP_PX, width)
  return { drawX, drawWidth: width, tapX: drawX + width / 2 - tapWidth / 2, tapWidth }
}

// ---- Night (AC-8) --------------------------------------------------------------

/** Runs of neighbouring points with `darkShare ≥ 0.5`, each as `[start, end)` in ms. */
export const nightRuns = (
  points: readonly SeriesPoint[],
  bucketS: number,
): readonly { readonly start: number; readonly end: number }[] =>
  // A gap ends a run too: nothing is known about the night across it.
  splitSegments(points, bucketS).flatMap((segment) =>
    segment
      .reduce<readonly (readonly SeriesPoint[])[]>(
        (runs, point) =>
          point.darkShare < 0.5
            ? [...runs, []]
            : [...runs.slice(0, -1), [...(runs.at(-1) ?? []), point]],
        [[]],
      )
      .filter((run) => run.length > 0)
      .map((run) => ({
        start: Date.parse(run[0]?.t ?? ''),
        end: Date.parse(run.at(-1)?.t ?? '') + bucketS * 1000,
      })),
  )

// ---- Crosshair (AC-10) -------------------------------------------------------------

/** Index of the point nearest in time to `ms`; -1 with no points. */
export const nearestPoint = (points: readonly SeriesPoint[], ms: number): number =>
  points.reduce(
    (best, point, i) => {
      const distance = Math.abs(Date.parse(point.t) - ms)
      return distance < best.distance ? { index: i, distance } : best
    },
    { index: -1, distance: Number.POSITIVE_INFINITY },
  ).index

/** One crosshair step: Left and Right one point, Home and End the ends (AC-10). */
export const stepIndex = (
  index: number | null,
  key: 'ArrowLeft' | 'ArrowRight' | 'Home' | 'End',
  count: number,
): number | null => {
  if (count === 0) return null
  const last = count - 1
  switch (key) {
    case 'Home':
      return 0
    case 'End':
      return last
    case 'ArrowLeft':
      return index === null ? last : Math.max(0, index - 1)
    case 'ArrowRight':
      return index === null ? last : Math.min(last, index + 1)
    default: {
      const unhandled: never = key
      throw new Error(`Unhandled key: ${String(unhandled)}`)
    }
  }
}

/** The chart's lowest min and highest max, for its `aria-label`; null with no points. */
export const chartSummary = (
  metric: ChartMetric,
  points: readonly SeriesPoint[],
): { readonly lo: number; readonly hi: number } | null =>
  points.length === 0
    ? null
    : {
        lo: Math.min(...points.map((p) => p[metric].min)),
        hi: Math.max(...points.map((p) => p[metric].max)),
      }

export const CHART_ORDER = METRICS

/** The range the live fold applies to. */
export const LIVE_RANGE: ChartRange = '1h'
