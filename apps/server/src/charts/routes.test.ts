import {
  API_ROUTES,
  CHART_RANGES,
  ReadingSeriesSchema,
  SERIES_FAULT_LIMIT,
  snapFrom,
  type ApiError,
  type FaultDto,
  type ReadingSeries,
} from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import type { FaultRow, ReadingRow } from '../db/schema.ts'
import { createMemoryEvalStore } from '../eval/memory-store.ts'
import { createLiveHub } from '../live/hub.ts'
import type { Log } from '../log.ts'
import { createMemoryStore } from '../readings/memory-store.ts'
import { manualClock, recordingPush, silentLog, TEST_ADMIN_KEY, freshSettings } from '../testing.ts'
import {
  bucketRows,
  selectSeriesFaults,
  seriesFaultOrder,
  seriesWindow,
  toSeriesPoint,
  type BucketRow,
} from './series.ts'

const NOW = '2026-12-05T10:00:07.000Z'

const setup = (log: Log = silentLog) => {
  const { store, state } = createMemoryStore()
  const clock = manualClock(NOW)
  const app = createApp({
    adminKey: TEST_ADMIN_KEY,
    settings: freshSettings(),
    deviceKey: 'test-device-key-0123456789abcdef-xyz',
    evalStore: createMemoryEvalStore(state).store,
    bootedAt: new Date('2026-12-05T09:00:00.000Z'),
    store,
    push: recordingPush(),
    live: createLiveHub(),
    now: clock.now,
    log,
  })
  return { app, state, clock }
}

const readingRow = (id: number, at: string, over: Partial<ReadingRow> = {}): ReadingRow => ({
  id,
  receivedAt: new Date(at),
  sessionId: '9f3c2a1b',
  seq: id,
  voltageV: 12,
  currentA: 0.5,
  tempC: 30,
  lightPct: 80,
  dustPct: 10,
  rawVoltage: 500,
  rawCurrent: 300,
  rawTemp: 180,
  rawLight: 800,
  rawDust: 100,
  faultMask: 0,
  dark: false,
  demo: false,
  ...over,
})

const faultRow = (
  id: number,
  openedAt: string,
  clearedAt: string | null,
  over: Partial<FaultRow> = {},
): FaultRow => ({
  id,
  type: 'overheat',
  demo: false,
  triggerValue: 61,
  limitValue: 60,
  worstValue: 62,
  detectedAt: new Date(openedAt),
  openedAt: new Date(openedAt),
  pushSentAt: null,
  clearedAt: clearedAt === null ? null : new Date(clearedAt),
  openReadingId: null,
  clearReadingId: null,
  ...over,
})

const getSeries = async (app: ReturnType<typeof setup>['app'], query: string) => {
  const res = await app.request(`${API_ROUTES.series}${query}`)
  return { res, body: (await res.json()) as unknown }
}

describe('seriesWindow and snapFrom (AC-1)', () => {
  it('snaps from up to the next bucket boundary, so at most 240 whole buckets fit', () => {
    for (const range of CHART_RANGES) {
      const window = seriesWindow(range, new Date(NOW))
      const bucketMs = window.bucketS * 1000
      expect(window.from.getTime() % bucketMs).toBe(0)
      expect(window.from.getTime()).toBeGreaterThanOrEqual(window.to.getTime() - 240 * bucketMs)
      expect(
        Math.ceil((window.to.getTime() - window.from.getTime()) / bucketMs),
      ).toBeLessThanOrEqual(240)
    }
    expect(seriesWindow('1h', new Date(NOW)).from.toISOString()).toBe('2026-12-05T09:00:15.000Z')
  })

  it('keeps from on a boundary when to minus the range already sits on one', () => {
    expect(new Date(snapFrom(Date.parse('2026-12-05T10:00:00.000Z'), '1h')).toISOString()).toBe(
      '2026-12-05T09:00:00.000Z',
    )
  })
})

describe('bucketRows and toSeriesPoint (AC-1)', () => {
  it('aligns buckets to the epoch, includes both window ends, and takes wattage per reading', () => {
    const window = seriesWindow('1h', new Date(NOW))
    const rows = bucketRows(
      [
        readingRow(1, '2026-12-05T09:00:14.999Z'), // before from
        readingRow(2, '2026-12-05T09:00:15.000Z', { voltageV: 10, currentA: 1 }), // on from
        readingRow(3, '2026-12-05T09:00:20.000Z', { voltageV: 20, currentA: 0.1, dark: true }),
        readingRow(4, NOW, { tempC: 64.26 }), // on to
      ],
      window,
    )
    expect(rows.map((row) => row.t.toISOString())).toEqual([
      '2026-12-05T09:00:15.000Z',
      '2026-12-05T10:00:00.000Z',
    ])
    const first = toSeriesPoint(rows[0] as BucketRow)
    expect(first.n).toBe(2)
    // min(V × A) is 2, not min(V) × min(A) = 1.
    expect(first.wattageW).toEqual({ avg: 6, min: 2, max: 10 })
    expect(first.voltageV).toEqual({ avg: 15, min: 10, max: 20 })
    expect(first.darkShare).toBe(0.5)
    expect(toSeriesPoint(rows[1] as BucketRow).tempC).toEqual({ avg: 64.3, min: 64.3, max: 64.3 })
  })

  it('rounds each unit by UNIT_DECIMALS and light to 1 decimal', () => {
    const point = toSeriesPoint({
      t: new Date(NOW),
      n: 3,
      darkShare: 1 / 3,
      vAvg: 12.3456,
      vMin: 12.1,
      vMax: 12.6,
      wAvg: 5.4321,
      wMin: 5,
      wMax: 6,
      tempAvg: 41.26,
      tempMin: 41,
      tempMax: 42,
      lightAvg: 77.77,
      lightMin: 70,
      lightMax: 80,
    })
    expect(point.voltageV.avg).toBe(12.35)
    expect(point.wattageW.avg).toBe(5.43)
    expect(point.tempC.avg).toBe(41.3)
    expect(point.lightPct.avg).toBe(77.8)
    expect(point.darkShare).toBe(0.33)
  })
})

const dto = (id: number, openedAt: string, clearedAt: string | null): FaultDto => ({
  id,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 61,
  limitValue: 60,
  worstValue: 62,
  detectedAt: openedAt,
  openedAt,
  pushSentAt: null,
  clearedAt,
})

describe('selectSeriesFaults (AC-2)', () => {
  it('keeps every open fault, then the newest cleared, sorted oldest first, and flags truncation', () => {
    const base = Date.parse('2026-12-01T00:00:00.000Z')
    const cleared = Array.from({ length: 250 }, (_, i) => {
      const opened = new Date(base + i * 60_000).toISOString()
      return dto(i + 1, opened, new Date(base + i * 60_000 + 1000).toISOString())
    })
    const open = dto(999, '2026-11-30T00:00:00.000Z', null)
    const ordered = [open, ...cleared].toSorted(seriesFaultOrder).slice(0, SERIES_FAULT_LIMIT + 1)
    const { faults, truncated } = selectSeriesFaults(ordered)
    expect(truncated).toBe(true)
    expect(faults).toHaveLength(SERIES_FAULT_LIMIT)
    expect(faults[0]?.id).toBe(999)
    expect(faults.at(-1)?.id).toBe(250)
    expect(faults[1]?.id).toBe(52)
  })

  it('is not truncated at exactly the limit', () => {
    const faults = Array.from({ length: SERIES_FAULT_LIMIT }, (_, i) =>
      dto(i + 1, new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), null),
    )
    expect(selectSeriesFaults(faults).truncated).toBe(false)
  })
})

describe('GET /api/readings/series (AC-1, AC-2, AC-12)', () => {
  it('returns a ReadingSeries for every range that parses with the shared schema', async () => {
    const { app, state } = setup()
    state.readings = [
      readingRow(1, '2026-12-05T09:59:50.000Z'),
      readingRow(2, '2026-12-05T09:59:55.000Z', { tempC: 34 }),
    ]
    for (const range of CHART_RANGES) {
      const { res, body } = await getSeries(app, `?range=${range}`)
      expect(res.status).toBe(200)
      const series = ReadingSeriesSchema.parse(body)
      expect(series.range).toBe(range)
      expect(series.to).toBe(NOW)
      expect(series.points.reduce((sum, point) => sum + point.n, 0)).toBe(2)
    }
  })

  it('returns only buckets with readings, oldest first, including demo readings', async () => {
    const { app, state } = setup()
    state.readings = [
      readingRow(1, '2026-12-05T09:10:00.000Z'),
      readingRow(2, '2026-12-05T09:40:00.000Z', { demo: true }),
    ]
    const { body } = await getSeries(app, '?range=1h')
    const series = body as ReadingSeries
    expect(series.points.map((point) => point.t)).toEqual([
      '2026-12-05T09:10:00.000Z',
      '2026-12-05T09:40:00.000Z',
    ])
    expect(series.bucketS).toBe(15)
    expect(series.from).toBe('2026-12-05T09:00:15.000Z')
  })

  it('returns faults overlapping the window, any type, oldest first', async () => {
    const { app, state } = setup()
    state.faults = [
      faultRow(1, '2026-12-05T08:00:00.000Z', '2026-12-05T08:30:00.000Z'), // before from
      faultRow(2, '2026-12-05T08:50:00.000Z', '2026-12-05T09:10:00.000Z'), // overlaps from
      faultRow(3, '2026-12-05T09:30:00.000Z', null, { type: 'offline', limitValue: 30 }),
      faultRow(4, '2026-12-05T09:20:00.000Z', '2026-12-05T09:25:00.000Z', { demo: true }),
    ]
    const { body } = await getSeries(app, '?range=1h')
    const series = body as ReadingSeries
    expect(series.faults.map((fault) => fault.id)).toEqual([2, 4, 3])
    expect(series.faultsTruncated).toBe(false)
  })

  it('answers 422 invalid_body with the path range for an unknown or missing range', async () => {
    const { app } = setup()
    for (const query of ['?range=2h', '', '?range=']) {
      const { res, body } = await getSeries(app, query)
      expect(res.status).toBe(422)
      const error = body as ApiError
      expect(error.ok).toBe(false)
      expect(error.error).toBe('invalid_body')
      expect(error.issues?.[0]?.path).toEqual(['range'])
    }
  })

  it('logs one series line with range, buckets, readings and ms', async () => {
    const lines: { msg: string; fields?: Readonly<Record<string, unknown>> }[] = []
    const log: Log = { ...silentLog, info: (msg, fields) => lines.push({ msg, fields }) }
    const { app, state } = setup(log)
    state.readings = [readingRow(1, '2026-12-05T09:59:50.000Z')]
    await getSeries(app, '?range=7d')
    const line = lines.find((entry) => entry.msg === 'series')
    expect(line?.fields).toMatchObject({ range: '7d', buckets: 1, readings: 1 })
    expect(typeof line?.fields?.ms).toBe('number')
  })

  it('a store failure answers 500 through onError', async () => {
    const { app, state } = setup()
    Object.defineProperty(state, 'readings', {
      get: () => {
        throw new Error('db down')
      },
    })
    const { res } = await getSeries(app, '?range=1h')
    expect(res.status).toBe(500)
  })

  it('a worst case response (240 points, 200 faults) stays under 130 KB, points under 60 KB (AC-12)', async () => {
    const { app, state } = setup()
    const window = seriesWindow('1h', new Date(NOW))
    state.readings = Array.from({ length: 240 }, (_, i) =>
      readingRow(i + 1, new Date(window.from.getTime() + i * 15_000).toISOString(), {
        voltageV: 12.345678,
        currentA: 0.876543,
        tempC: 41.234567,
        lightPct: 77.654321,
        dark: i % 3 === 0,
      }),
    )
    state.faults = Array.from({ length: 220 }, (_, i) =>
      faultRow(i + 1, new Date(window.from.getTime() + i * 1000).toISOString(), null),
    )
    const res = await app.request(`${API_ROUTES.series}?range=1h`)
    const text = await res.text()
    const series = JSON.parse(text) as ReadingSeries
    expect(series.points).toHaveLength(240)
    expect(series.faults).toHaveLength(200)
    expect(series.faultsTruncated).toBe(true)
    expect(text.length).toBeLessThanOrEqual(130 * 1024)
    expect(JSON.stringify(series.points).length).toBeLessThanOrEqual(60 * 1024)
  })
})
