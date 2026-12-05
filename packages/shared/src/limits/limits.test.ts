import { describe, expect, it } from 'vitest'
import { GOLDEN_LIMITS_LINE, GOLDEN_LIMITS_LINE_LIMITS } from '../serial/fixtures'
import { buildLimitsLine, checksum } from '../serial/serial'
import {
  BOARD_DEFAULT_LIMITS,
  LimitsPutSchema,
  NOT_TAKEN_AFTER_MS,
  clearPoint,
  limitStatus,
  limitsToSend,
  sameBoardLimit,
  type LimitStatusInput,
} from './limits'

const VALID = { ot: 35, lo: 2.5, sh: 30, offlineAfterS: 30 }

const issuePaths = (body: unknown): string[] => {
  const parsed = LimitsPutSchema.safeParse(body)
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'))
}

describe('LimitsPutSchema (AC-4)', () => {
  it('accepts values on their step inside the ranges, edges included', () => {
    expect(issuePaths(VALID)).toEqual([])
    expect(issuePaths({ ot: 30, lo: 0.5, sh: 15, offlineAfterS: 10 })).toEqual([])
    expect(issuePaths({ ot: 80, lo: 20, sh: 54, offlineAfterS: 600 })).toEqual([])
    expect(issuePaths({ ...VALID, ot: 45.5, lo: 2.55 })).toEqual([])
  })

  it('names the field that is off its step or out of range', () => {
    expect(issuePaths({ ...VALID, lo: 2.53 })).toEqual(['lo'])
    expect(issuePaths({ ...VALID, ot: 45.2 })).toEqual(['ot'])
    expect(issuePaths({ ...VALID, sh: 30.5 })).toEqual(['sh'])
    expect(issuePaths({ ...VALID, offlineAfterS: 5 })).toEqual(['offlineAfterS'])
    expect(issuePaths({ ...VALID, offlineAfterS: 30.5 })).toEqual(['offlineAfterS'])
    expect(issuePaths({ ...VALID, ot: 95 })).toEqual(['ot'])
    expect(issuePaths({ ...VALID, sh: 56 })).toEqual(['sh'])
  })

  it('needs all four values', () => {
    expect(issuePaths({ ot: 35, lo: 2.5, sh: 30 })).toEqual(['offlineAfterS'])
  })
})

describe('sameBoardLimit and limitsToSend (AC-5)', () => {
  it('compares after rounding to the key decimals', () => {
    expect(sameBoardLimit('lo', 2.5499999, 2.55)).toBe(true)
    expect(sameBoardLimit('ot', 35, 35.04)).toBe(true)
    expect(sameBoardLimit('ot', 35, 35.5)).toBe(false)
    expect(sameBoardLimit('sh', 30, undefined)).toBe(false)
  })

  it('sends nothing while nothing is set', () => {
    expect(limitsToSend(null, { ot: 50 })).toBeNull()
  })

  it('sends the set limits while any key differs or is missing, rounded', () => {
    const set = { ot: 35, lo: 2.5499999, sh: 30 }
    expect(limitsToSend(set, { ot: 50, lo: 2.55, sh: 30 })).toEqual({ ot: 35, lo: 2.55, sh: 30 })
    expect(limitsToSend(set, { ot: 35, lo: 2.55 })).toEqual({ ot: 35, lo: 2.55, sh: 30 })
    expect(limitsToSend(set, null)).toEqual({ ot: 35, lo: 2.55, sh: 30 })
  })

  it('stops once the board reports the same values', () => {
    const set = { ot: 35, lo: 2.5499999, sh: 30 }
    expect(limitsToSend(set, { ot: 35, pc: 1, lo: 2.55, sh: 30, dk: 10 })).toBeNull()
  })
})

describe('limitStatus (AC-11)', () => {
  const now = new Date('2026-12-05T10:00:00.000Z')
  const base: LimitStatusInput = {
    key: 'ot',
    set: 35,
    reported: 50,
    online: true,
    since: now,
    now,
  }
  const ago = (ms: number) => new Date(now.getTime() - ms)

  it('is applied when nothing is set or the board reports the set value', () => {
    expect(limitStatus({ ...base, set: null })).toBe('applied')
    expect(limitStatus({ ...base, reported: 35 })).toBe('applied')
  })

  it('waits while online for up to 2 minutes, then says not taken', () => {
    expect(limitStatus({ ...base, since: ago(NOT_TAKEN_AFTER_MS) })).toBe('waiting')
    expect(limitStatus({ ...base, since: ago(NOT_TAKEN_AFTER_MS + 1) })).toBe('not_taken')
  })

  it('says it will apply on reconnect while offline', () => {
    expect(limitStatus({ ...base, online: false, since: ago(10 * 60_000) })).toBe('offline')
  })

  it('counts a missing report as differing', () => {
    expect(limitStatus({ ...base, reported: undefined })).toBe('waiting')
  })
})

describe('clear points', () => {
  it('mirror limits.h', () => {
    expect(clearPoint('ot', 50)).toBe(46)
    expect(clearPoint('lo', 2.5)).toBeCloseTo(3)
    expect(clearPoint('sh', 30)).toBe(35)
  })
})

describe('L line (AC-6)', () => {
  it('builds the golden line byte for byte', () => {
    expect(buildLimitsLine(GOLDEN_LIMITS_LINE_LIMITS)).toBe(GOLDEN_LIMITS_LINE)
    const body = GOLDEN_LIMITS_LINE.slice(0, GOLDEN_LIMITS_LINE.lastIndexOf('*'))
    expect(GOLDEN_LIMITS_LINE.endsWith(`*${checksum(body)}`)).toBe(true)
  })

  it('prints the defaults with fixed decimals', () => {
    expect(buildLimitsLine(BOARD_DEFAULT_LIMITS)).toMatch(
      /^L,1,ot=50\.0,lo=2\.50,sh=30\*[0-9A-F]{2}$/,
    )
  })
})
