import { describe, expect, it } from 'vitest'
import { GOLDEN_READINGS } from '../serial/fixtures'
import {
  ReadingPostSchema,
  activeFaults,
  detectedAt,
  metricValue,
  roundTo,
  wattage,
  type ReadingPost,
} from './readings'

const valid: ReadingPost = GOLDEN_READINGS[1]!.expected

const withChange = (change: Record<string, unknown>): unknown => ({ ...valid, ...change })

const rejects = (body: unknown): readonly string[] => {
  const result = ReadingPostSchema.safeParse(body)
  expect(result.success).toBe(false)
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'))
}

describe('ReadingPostSchema', () => {
  it('accepts every golden body', () => {
    for (const golden of GOLDEN_READINGS) {
      expect(ReadingPostSchema.safeParse(golden.expected).success).toBe(true)
    }
  })

  it.each([
    ['voltageV', 30.01],
    ['voltageV', -0.1],
    ['currentA', 10.5],
    ['tempC', -41],
    ['tempC', 126],
    ['lightPct', 101],
    ['dustPct', -1],
    ['seq', 0],
    ['seq', 4_294_967_296],
    ['seq', 1.5],
    ['flags', 4],
  ])('rejects %s = %s', (field, value) => {
    expect(rejects(withChange({ [field]: value }))).toContain(field)
  })

  it('rejects a raw count outside 0 to 1023 or not an integer', () => {
    expect(rejects(withChange({ raw: { ...valid.raw, temp: 1024 } }))).toContain('raw.temp')
    expect(rejects(withChange({ raw: { ...valid.raw, light: -1 } }))).toContain('raw.light')
    expect(rejects(withChange({ raw: { ...valid.raw, dust: 12.5 } }))).toContain('raw.dust')
  })

  it('rejects a reserved fault bit (mask 16)', () => {
    expect(rejects(withChange({ faultMask: 16, faultAgesMs: [1] }))).toContain('faultMask')
  })

  it('rejects ages that do not match the set bits', () => {
    expect(rejects(withChange({ faultMask: 1, faultAgesMs: [1, 2] }))).toContain('faultAgesMs')
    expect(rejects(withChange({ faultMask: 9, faultAgesMs: [1] }))).toContain('faultAgesMs')
    expect(rejects(withChange({ faultMask: 0, faultAgesMs: [5] }))).toContain('faultAgesMs')
  })

  it('rejects an age over a day', () => {
    expect(rejects(withChange({ faultAgesMs: [86_400_001] }))).toContain('faultAgesMs.0')
  })

  it('rejects any version other than 1', () => {
    expect(rejects(withChange({ v: 2 }))).toContain('v')
  })

  it('rejects a session id that is not 8 lowercase hex characters', () => {
    expect(rejects(withChange({ sessionId: '9F3C2A1B' }))).toContain('sessionId')
    expect(rejects(withChange({ sessionId: 'abc' }))).toContain('sessionId')
  })

  it('rejects a non finite limit and strips unknown limit keys', () => {
    expect(rejects(withChange({ limits: { ot: Number.POSITIVE_INFINITY } }))).toContain('limits.ot')
    const parsed = ReadingPostSchema.parse(withChange({ limits: { ot: 60, zz: 3 } }))
    expect(parsed.limits).toEqual({ ot: 60 })
  })

  it('accepts a body without limits', () => {
    const { limits: _omitted, ...withoutLimits } = valid
    expect(ReadingPostSchema.parse(withoutLimits).limits).toBeUndefined()
  })
})

describe('reading helpers', () => {
  it('computes wattage as V × A', () => {
    expect(roundTo(wattage(12.38, 0.815), 2)).toBe(10.09)
    expect(wattage(0, 5)).toBe(0)
  })

  it('reads each board fault metric', () => {
    const reading = { voltageV: 12, currentA: 0.5, tempC: 64.2, lightPct: 24 }
    expect(metricValue('overheat', reading)).toBe(64.2)
    expect(metricValue('low_output', reading)).toBe(6)
    expect(metricValue('panel_cut', reading)).toBe(12)
    expect(metricValue('shading', reading)).toBe(24)
  })

  it('computes detectedAt as the receive time minus the age', () => {
    const receivedAt = new Date('2026-12-02T10:00:05.000Z')
    expect(detectedAt(receivedAt, 1890).toISOString()).toBe('2026-12-02T10:00:03.110Z')
  })

  it('pairs each set bit with its age, lowest bit first', () => {
    expect(activeFaults({ faultMask: 9, faultAgesMs: [5200, 900] })).toEqual([
      { type: 'overheat', ageMs: 5200 },
      { type: 'shading', ageMs: 900 },
    ])
  })
})
