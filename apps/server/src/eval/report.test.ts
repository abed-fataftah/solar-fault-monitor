import type { EvalRunDto, EvalSessionDto, FaultDto } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { buildReport, stats, wilson } from './report.ts'
import type { SessionData } from './store.ts'

const T0 = Date.parse('2026-12-05T10:00:00.000Z')
const at = (s: number): string => new Date(T0 + s * 1000).toISOString()

describe('stats (AC-11)', () => {
  it('takes the mean of the two middle values when n is even and counts negatives', () => {
    expect(stats([4, null, 1, 3, -2])).toEqual({
      n: 4,
      median: 2,
      min: -2,
      max: 4,
      mean: 1.5,
      negative: 1,
    })
    expect(stats([5, 1, 3]).median).toBe(3)
    expect(stats([null])).toMatchObject({ n: 0, median: null })
  })
})

describe('wilson (AC-13)', () => {
  it('gives the 95% Wilson score interval', () => {
    const r = wilson(9, 10)
    expect(r.rate).toBe(0.9)
    expect(r.low).toBeCloseTo(0.596, 3)
    expect(r.high).toBeCloseTo(0.982, 3)
    expect(wilson(10, 10).high).toBe(1)
    expect(wilson(0, 0).rate).toBeNull()
  })
})

const session = (over: Partial<EvalSessionDto> = {}): EvalSessionDto => ({
  id: 1,
  label: 'desk',
  note: null,
  startedAt: at(0),
  endedAt: at(7200),
  limits: { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 },
  offlineAfterS: 30,
  excluded: false,
  excludeReason: null,
  ...over,
})

const quiet = (
  id: number,
  scenario: EvalRunDto['quietScenario'],
  from: number,
  to: number,
): EvalRunDto => ({
  id,
  sessionId: 1,
  kind: 'quiet',
  expectedType: null,
  demo: null,
  method: null,
  chainFrom: null,
  quietScenario: scenario,
  windowS: null,
  clearWindowS: null,
  startedAt: at(from),
  restoredAt: null,
  endedAt: at(to),
  aborted: false,
  invalid: false,
  invalidReason: null,
  note: null,
})

const fault = (id: number, type: FaultDto['type'], opened: number): FaultDto => ({
  id,
  type,
  demo: false,
  severity: 'warning',
  metricUnit: '%',
  triggerValue: 20,
  limitValue: 30,
  worstValue: 18,
  detectedAt: at(opened - 2),
  openedAt: at(opened),
  pushSentAt: null,
  clearedAt: at(opened + 30),
})

describe('false alarms and lists (AC-8, AC-13)', () => {
  const data: SessionData = {
    session: session(),
    runs: [quiet(1, 'room_light', 100, 1900), quiet(2, 'sun', 2000, 3800)],
    faults: [fault(1, 'shading', 2500), fault(2, 'offline', 3000), fault(3, 'overheat', 5000)],
    sends: [],
    receipts: [],
  }
  const report = buildReport({
    included: [data],
    allSessions: [data.session, session({ id: 2, excluded: true, excludeReason: 'x' })],
    now: new Date(T0 + 1e7),
  })

  it('rates false alarms per hour with offline apart, and the rule of three at zero', () => {
    expect(report.quiet.find((q) => q.scenario === 'room_light')).toMatchObject({
      hours: 0.5,
      count: 0,
      upperBound: 6,
    })
    expect(report.quiet.find((q) => q.scenario === 'sun')).toMatchObject({
      count: 1,
      perHour: 2,
      offline: 1,
    })
    expect(report.quiet.find((q) => q.scenario === 'all')).toMatchObject({ hours: 1, count: 1 })
    expect(report.quietAlarms.map((a) => a.fault.id)).toEqual([1, 2])
  })

  it('lists faults between runs and excluded sessions', () => {
    expect(report.betweenRunFaults.map((f) => f.id)).toEqual([3])
    expect(report.excludedSessions.map((s) => s.id)).toEqual([2])
  })

  it('gives the same output for the same input', () => {
    const again = buildReport({
      included: [data],
      allSessions: [data.session, session({ id: 2, excluded: true, excludeReason: 'x' })],
      now: new Date(T0 + 1e7),
    })
    expect(JSON.stringify(again)).toBe(JSON.stringify(report))
  })
})
