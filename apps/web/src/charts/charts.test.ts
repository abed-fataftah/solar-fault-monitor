import {
  chartOfFault,
  snapFrom,
  type FaultDto,
  type ReadingDto,
  type ReadingSeries,
  type SeriesPoint,
  type Stat,
} from '@solar/shared'
import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { handleLiveEvent } from '@/live/use-live'
import { RANGE_KEY, readRange, writeRange } from './range-store'
import {
  bandPixels,
  bandSpan,
  bandsFor,
  chartSummary,
  foldReading,
  nearestPoint,
  nightRuns,
  pickTicks,
  splitSegments,
  stepIndex,
  xDomain,
  yDomain,
  type CachedSeries,
} from './series-model'
import { seriesQueryKey } from './use-series'

// Spec 0013: the Charts tab's plain logic.

const stat = (avg: number, min = avg, max = avg): Stat => ({ avg, min, max })

const point = (t: string, over: Partial<SeriesPoint> = {}): SeriesPoint => ({
  t,
  n: 3,
  voltageV: stat(12.4, 12.1, 12.6),
  wattageW: stat(10, 9, 11),
  tempC: stat(40, 39, 41),
  lightPct: stat(80, 78, 82),
  darkShare: 0,
  ...over,
})

const at = (base: string, seconds: number): string =>
  new Date(Date.parse(base) + seconds * 1000).toISOString()

const BASE = '2026-12-05T09:00:00.000Z'

const series = (
  points: readonly SeriesPoint[],
  over: Partial<ReadingSeries> = {},
): CachedSeries => ({
  range: '1h',
  bucketS: 15,
  from: BASE,
  to: '2026-12-05T10:00:00.000Z',
  points: [...points],
  faults: [],
  faultsTruncated: false,
  ...over,
})

const reading = (id: number, receivedAt: string, over: Partial<ReadingDto> = {}): ReadingDto => ({
  id,
  receivedAt,
  voltageV: 12,
  currentA: 0.5,
  wattageW: 6,
  tempC: 30,
  lightPct: 80,
  dustPct: 10,
  dark: false,
  demo: false,
  faultTypes: [],
  ...over,
})

const fault = (id: number, over: Partial<FaultDto> = {}): FaultDto => ({
  id,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 61,
  limitValue: 60,
  worstValue: 62,
  detectedAt: at(BASE, 600),
  openedAt: at(BASE, 600),
  pushSentAt: null,
  clearedAt: at(BASE, 900),
  ...over,
})

describe('foldReading (AC-9)', () => {
  const last = '2026-12-05T09:59:45.000Z'

  it('updates the last point for a reading in its bucket: average, min, max and darkShare', () => {
    const start = series([point(last, { n: 1, tempC: stat(40), darkShare: 0 })])
    const next = foldReading(start, reading(10, at(last, 5), { tempC: 50, dark: true }))
    const p = next.points.at(-1)
    expect(next.points).toHaveLength(1)
    expect(p?.n).toBe(2)
    expect(p?.tempC).toEqual({ avg: 45, min: 40, max: 50 })
    expect(p?.darkShare).toBe(0.5)
    expect(next.to).toBe(at(last, 5))
  })

  it('appends a point for the next bucket and snaps from like the server', () => {
    const start = series([point(last)])
    const receivedAt = '2026-12-05T10:00:07.000Z'
    const next = foldReading(start, reading(10, receivedAt))
    expect(next.points.map((p) => p.t)).toEqual([last, '2026-12-05T10:00:00.000Z'])
    expect(next.from).toBe(new Date(snapFrom(Date.parse(receivedAt), '1h')).toISOString())
    expect(next.from).toBe('2026-12-05T09:00:15.000Z')
  })

  it('drops points before the snapped from', () => {
    const start = series([point(BASE), point(last)])
    const next = foldReading(start, reading(10, '2026-12-05T10:00:20.000Z'))
    expect(next.points.map((p) => p.t)).not.toContain(BASE)
  })

  it('ignores a repeated id and a reading older than the last bucket', () => {
    const start = foldReading(series([point(last)]), reading(10, at(last, 5)))
    expect(foldReading(start, reading(10, at(last, 6)))).toBe(start)
    expect(foldReading(start, reading(11, at(last, -30)))).toBe(start)
  })

  it('keeps an exact average over 720 folds, and min ≤ avg ≤ max', () => {
    const values = Array.from({ length: 720 }, (_, i) => 20 + ((i * 37) % 101) / 10)
    const folded = values.reduce(
      (acc, value, i) =>
        foldReading(acc, reading(i + 1, at('2026-12-05T10:00:00.000Z', i * 5), { tempC: value })),
      series([]),
    )
    const sums = new Map<string, number[]>()
    values.forEach((value, i) => {
      const t = new Date(
        Math.floor(Date.parse(at('2026-12-05T10:00:00.000Z', i * 5)) / 15000) * 15000,
      ).toISOString()
      sums.set(t, [...(sums.get(t) ?? []), value])
    })
    for (const p of folded.points) {
      const group = sums.get(p.t) ?? []
      const exact = group.reduce((a, b) => a + b, 0) / group.length
      expect(p.tempC.avg).toBe(Math.round(exact * 10) / 10)
      expect(p.tempC.min).toBeLessThanOrEqual(p.tempC.avg)
      expect(p.tempC.avg).toBeLessThanOrEqual(p.tempC.max)
    }
    expect(folded.points.length).toBeLessThanOrEqual(240)
  })
})

describe('handleLiveEvent and Charts (AC-9)', () => {
  it('folds a reading into the cached 1 h series before the snapshot has loaded', () => {
    const client = new QueryClient()
    client.setQueryData(seriesQueryKey('1h'), series([point('2026-12-05T09:59:45.000Z')]))
    handleLiveEvent(
      client,
      { event: 'reading', data: reading(5, '2026-12-05T10:00:01.000Z') },
      () => undefined,
    )
    expect(client.getQueryData<CachedSeries>(seriesQueryKey('1h'))?.points).toHaveLength(2)
  })

  it('never folds into the longer ranges, and caches nothing when 1 h is not cached', () => {
    const client = new QueryClient()
    const sixHours = series([point('2026-12-05T09:58:30.000Z')], { range: '6h', bucketS: 90 })
    client.setQueryData(seriesQueryKey('6h'), sixHours)
    handleLiveEvent(
      client,
      { event: 'reading', data: reading(5, '2026-12-05T10:00:01.000Z') },
      () => undefined,
    )
    expect(client.getQueryData(seriesQueryKey('6h'))).toBe(sixHours)
    expect(client.getQueryData(seriesQueryKey('1h'))).toBeUndefined()
  })

  it('invalidates every cached range on a fault event', () => {
    const client = new QueryClient()
    client.setQueryData(seriesQueryKey('1h'), series([]))
    client.setQueryData(seriesQueryKey('7d'), series([], { range: '7d', bucketS: 3600 }))
    handleLiveEvent(client, { event: 'fault', data: fault(1) }, () => undefined)
    expect(client.getQueryState(seriesQueryKey('1h'))?.isInvalidated).toBe(true)
    expect(client.getQueryState(seriesQueryKey('7d'))?.isInvalidated).toBe(true)
  })
})

describe('splitSegments (AC-5)', () => {
  it('breaks the line at a gap of two buckets and leaves a lone point as a dot', () => {
    const points = [
      point(at(BASE, 0)),
      point(at(BASE, 15)),
      point(at(BASE, 45)),
      point(at(BASE, 120)),
    ]
    expect(splitSegments(points, 15).map((s) => s.length)).toEqual([2, 1, 1])
  })

  it('returns nothing for no points', () => {
    expect(splitSegments([], 15)).toEqual([])
  })
})

describe('yDomain (AC-5, AC-7)', () => {
  it('keeps light at 0 to 100', () => {
    expect(yDomain('lightPct', [point(BASE, { lightPct: stat(140) })], 30)).toEqual([0, 100])
  })

  it('starts voltage and wattage at 0 and reaches the limit', () => {
    const [lo, hi] = yDomain('voltageV', [point(BASE)], 15)
    expect(lo).toBe(0)
    expect(hi).toBeGreaterThanOrEqual(15)
    expect(yDomain('wattageW', [], null)).toEqual([0, 1])
  })

  it('widens temperature to the limit with padding', () => {
    const [lo, hi] = yDomain('tempC', [point(BASE, { tempC: stat(40, 38, 42) })], 60)
    expect(lo).toBeLessThan(38)
    expect(hi).toBeGreaterThan(60)
  })

  it('falls back to 0 to 60 °C with no data and no limit, and widens a flat series by 1 °C', () => {
    expect(yDomain('tempC', [], null)).toEqual([0, 60])
    const [lo, hi] = yDomain('tempC', [point(BASE, { tempC: stat(30) })], null)
    expect(lo).toBeLessThanOrEqual(29)
    expect(hi).toBeGreaterThanOrEqual(31)
  })
})

describe('pickTicks (AC-5)', () => {
  it('never returns more than 5, taking every second tick', () => {
    expect(pickTicks([1, 2, 3, 4, 5])).toEqual([1, 2, 3, 4, 5])
    expect(pickTicks([1, 2, 3, 4, 5, 6, 7])).toEqual([1, 3, 5, 7])
    expect(pickTicks(Array.from({ length: 25 }, (_, i) => i)).length).toBeLessThanOrEqual(5)
  })
})

describe('xDomain (AC-9)', () => {
  it('moves the 1 h right edge to now when no reading arrives', () => {
    const now = Date.parse('2026-12-05T10:05:00.000Z')
    expect(xDomain(series([]), now)).toEqual([now - 3_600_000, now])
  })

  it('uses from and to on the longer ranges', () => {
    const s = series([], { range: '24h', bucketS: 360 })
    expect(xDomain(s, Date.now())).toEqual([Date.parse(s.from), Date.parse(s.to)])
  })
})

describe('bands (AC-2, AC-6)', () => {
  const domain = [Date.parse(BASE), Date.parse('2026-12-05T10:00:00.000Z')] as const

  it('clamps a fault opened before from, and runs an open fault to the right edge', () => {
    expect(bandSpan(fault(1, { openedAt: '2026-12-05T08:00:00.000Z' }), domain)?.start).toBe(
      domain[0],
    )
    expect(bandSpan(fault(2, { clearedAt: null }), domain)?.end).toBe(domain[1])
    expect(
      bandSpan(
        fault(3, { openedAt: '2026-12-05T07:00:00.000Z', clearedAt: '2026-12-05T08:00:00.000Z' }),
        domain,
      ),
    ).toBeNull()
  })

  it('puts overheat only on temperature and offline on all four, in openedAt order', () => {
    const faults = [
      fault(2, { type: 'offline', openedAt: at(BASE, 900) }),
      fault(1, { openedAt: at(BASE, 300) }),
    ]
    expect(bandsFor('tempC', faults).map((f) => f.id)).toEqual([1, 2])
    expect(bandsFor('voltageV', faults).map((f) => f.id)).toEqual([2])
    expect(chartOfFault('low_output')).toBe('wattageW')
    expect(chartOfFault('panel_cut')).toBe('voltageV')
    expect(chartOfFault('shading')).toBe('lightPct')
  })

  it('draws at least 2 px with a 44 px tap area centred on the band', () => {
    const thin = bandPixels(100, 100.5)
    expect(thin.drawWidth).toBe(2)
    expect(thin.tapWidth).toBe(44)
    expect(thin.tapX + thin.tapWidth / 2).toBeCloseTo(thin.drawX + thin.drawWidth / 2)
    expect(bandPixels(10, 90).drawWidth).toBe(80)
  })
})

describe('nightRuns (AC-8)', () => {
  it('groups neighbouring dark points and ends a run at a gap', () => {
    const points = [
      point(at(BASE, 0), { darkShare: 0.5 }),
      point(at(BASE, 15), { darkShare: 1 }),
      point(at(BASE, 30), { darkShare: 0.2 }),
      point(at(BASE, 45), { darkShare: 0.8 }),
      point(at(BASE, 120), { darkShare: 0.9 }),
    ]
    const runs = nightRuns(points, 15)
    expect(runs).toHaveLength(3)
    expect(runs[0]).toEqual({ start: Date.parse(BASE), end: Date.parse(at(BASE, 30)) })
  })
})

describe('crosshair (AC-10)', () => {
  const points = [point(at(BASE, 0)), point(at(BASE, 15)), point(at(BASE, 60))]

  it('snaps to the nearest point', () => {
    expect(nearestPoint(points, Date.parse(at(BASE, 20)))).toBe(1)
    expect(nearestPoint(points, Date.parse(at(BASE, 50)))).toBe(2)
    expect(nearestPoint([], 0)).toBe(-1)
  })

  it('steps with the arrow keys and jumps with Home and End', () => {
    expect(stepIndex(1, 'ArrowLeft', 3)).toBe(0)
    expect(stepIndex(0, 'ArrowLeft', 3)).toBe(0)
    expect(stepIndex(1, 'ArrowRight', 3)).toBe(2)
    expect(stepIndex(null, 'ArrowRight', 3)).toBe(2)
    expect(stepIndex(2, 'Home', 3)).toBe(0)
    expect(stepIndex(0, 'End', 3)).toBe(2)
    expect(stepIndex(null, 'End', 0)).toBeNull()
  })

  it('summarises a chart with its lowest min and highest max', () => {
    expect(chartSummary('tempC', points)).toEqual({ lo: 39, hi: 41 })
    expect(chartSummary('tempC', [])).toBeNull()
  })
})

const store = (value: string | null) => ({ getItem: () => value })

describe('remembered range (AC-4)', () => {
  it('reads the saved range, else 1h', () => {
    expect(readRange(store('24h'))).toBe('24h')
    expect(readRange(store(null))).toBe('1h')
    expect(readRange(store('2h'))).toBe('1h')
    expect(readRange(null)).toBe('1h')
    expect(
      readRange({
        getItem: () => {
          throw new Error('denied')
        },
      }),
    ).toBe('1h')
  })

  it('writes the range under solar.charts.range and survives a refused write', () => {
    const saved = new Map<string, string>()
    writeRange('7d', { setItem: (key, value) => void saved.set(key, value) })
    expect(saved.get(RANGE_KEY)).toBe('7d')
    expect(RANGE_KEY).toBe('solar.charts.range')
    expect(() =>
      writeRange('6h', {
        setItem: () => {
          throw new Error('quota')
        },
      }),
    ).not.toThrow()
  })
})
