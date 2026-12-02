import { describe, expect, it } from 'vitest'
import {
  FaultsQuerySchema,
  LiveSnapshotSchema,
  PushSubscribeBodySchema,
  SseEventSchema,
  formatValue,
  isOnline,
  type FaultDto,
} from './api'

const fault: FaultDto = {
  id: 7,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 64.2,
  limitValue: 60,
  worstValue: 66,
  detectedAt: '2026-12-02T10:00:03.110Z',
  openedAt: '2026-12-02T10:00:05.000Z',
  pushSentAt: null,
  clearedAt: null,
}

describe('isOnline', () => {
  it('is false before any reading is seen', () => {
    expect(isOnline(null, [])).toBe(false)
  })

  it('is true once a reading is seen and no offline fault is open', () => {
    expect(isOnline('2026-12-02T10:00:05.000Z', ['overheat'])).toBe(true)
  })

  it('is false while an offline fault is open', () => {
    expect(isOnline(new Date(), ['offline'])).toBe(false)
  })
})

describe('formatValue', () => {
  it('uses the serial line decimals per unit', () => {
    expect(formatValue(12.384, 'V', 'en')).toBe('12.38 V')
    expect(formatValue(0.8155, 'A', 'en')).toBe('0.816 A')
    expect(formatValue(10.0897, 'W', 'en')).toBe('10.09 W')
    expect(formatValue(64.25, '°C', 'en')).toBe('64.3 °C')
    expect(formatValue(24.4, '%', 'en')).toBe('24%')
    expect(formatValue(31.9, 's', 'en')).toBe('32 s')
  })

  it('uses Western digits in Arabic too', () => {
    expect(formatValue(64.2, '°C', 'ar')).toBe('64.2 °C')
  })

  it('never shows a negative zero', () => {
    expect(formatValue(-0.01, '°C', 'en')).toBe('0.0 °C')
    expect(formatValue(-5, '°C', 'en')).toBe('-5.0 °C')
  })
})

describe('app facing schemas', () => {
  it('accepts an empty snapshot', () => {
    const snapshot = {
      board: { online: false, lastSeenAt: null, dark: false, demo: false, limits: null },
      reading: null,
      openFaults: [],
    }
    expect(LiveSnapshotSchema.parse(snapshot)).toEqual(snapshot)
  })

  it('tells SSE events apart by name', () => {
    expect(SseEventSchema.parse({ event: 'fault', data: fault }).event).toBe('fault')
    expect(SseEventSchema.safeParse({ event: 'fault', data: { id: 1 } }).success).toBe(false)
    expect(SseEventSchema.safeParse({ event: 'nope', data: fault }).success).toBe(false)
  })

  it('rejects a reading DTO that lists offline as a board fault', () => {
    const reading = {
      id: 1,
      receivedAt: '2026-12-02T10:00:05.000Z',
      voltageV: 12,
      currentA: 0.5,
      wattageW: 6,
      tempC: 30,
      lightPct: 70,
      dustPct: 10,
      dark: false,
      demo: false,
      faultTypes: ['offline'],
    }
    expect(SseEventSchema.safeParse({ event: 'reading', data: reading }).success).toBe(false)
  })

  it('parses the history query string with defaults', () => {
    expect(FaultsQuerySchema.parse({})).toEqual({ limit: 30 })
    expect(FaultsQuerySchema.parse({ cursor: '40', limit: '10', demo: 'false' })).toEqual({
      cursor: 40,
      limit: 10,
      demo: false,
    })
    expect(FaultsQuerySchema.safeParse({ limit: '101' }).success).toBe(false)
    expect(FaultsQuerySchema.safeParse({ cursor: '-1' }).success).toBe(false)
  })

  it('validates the push subscribe body', () => {
    const body = {
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'key', auth: 'secret' },
      locale: 'ar',
    }
    expect(PushSubscribeBodySchema.safeParse(body).success).toBe(true)
    expect(PushSubscribeBodySchema.safeParse({ ...body, locale: 'fr' }).success).toBe(false)
    expect(PushSubscribeBodySchema.safeParse({ ...body, endpoint: 'not a url' }).success).toBe(
      false,
    )
  })
})
