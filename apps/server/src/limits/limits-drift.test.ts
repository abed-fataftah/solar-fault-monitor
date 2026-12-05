// The Uno's limits.h must match the shared limits contract (spec 0014, AC-2):
// the defaults in `LIMITS`, the ranges the `L` line may set, and the clear
// gaps the app shows. Lives in the server workspace because the shared
// package stays free of Node APIs.
import { readFileSync } from 'node:fs'
import {
  BOARD_DEFAULT_LIMITS,
  LIMIT_RANGES,
  LOW_OUTPUT_CLEAR_FACTOR,
  OVERHEAT_CLEAR_GAP_C,
  SHADING_CLEAR_GAP_PCT,
} from '@solar/shared'
import { describe, expect, it } from 'vitest'

const LIMITS_H = readFileSync(
  new URL('../../../../firmware/uno/include/limits.h', import.meta.url),
  'utf8',
)

/** A `constexpr float NAME = 12.5f;` value as a number. */
const floatConstant = (text: string, name: string): number | undefined => {
  const match = new RegExp(`constexpr float ${name} = ([0-9.]+)f;`).exec(text)
  return match?.[1] === undefined ? undefined : Number(match[1])
}

/** `constexpr Limits LIMITS = {ot, pc, lo, sh, dk};` in field order. */
const defaultLimits = (text: string): { ot: number; lo: number; sh: number } | undefined => {
  const match = /constexpr Limits LIMITS = \{([^}]+)\};/.exec(text)
  const values = match?.[1]?.split(',').map((part) => Number(part.trim().replace(/f$/, '')))
  if (values?.length !== 5) return undefined
  const [ot, , lo, sh] = values
  return ot === undefined || lo === undefined || sh === undefined ? undefined : { ot, lo, sh }
}

const rangesOf = (text: string) => ({
  ot: { min: floatConstant(text, 'OVERHEAT_MIN_C'), max: floatConstant(text, 'OVERHEAT_MAX_C') },
  lo: {
    min: floatConstant(text, 'LOW_OUTPUT_MIN_W'),
    max: floatConstant(text, 'LOW_OUTPUT_MAX_W'),
  },
  sh: { min: floatConstant(text, 'SHADING_MIN_PCT'), max: floatConstant(text, 'SHADING_MAX_PCT') },
})

const clearGapsOf = (text: string) => ({
  ot: floatConstant(text, 'OVERHEAT_CLEAR_GAP_C'),
  lo: floatConstant(text, 'LOW_OUTPUT_CLEAR_FACTOR'),
  sh: floatConstant(text, 'SHADING_CLEAR_GAP_PCT'),
})

const SHARED_RANGES = {
  ot: { min: LIMIT_RANGES.ot.min, max: LIMIT_RANGES.ot.max },
  lo: { min: LIMIT_RANGES.lo.min, max: LIMIT_RANGES.lo.max },
  sh: { min: LIMIT_RANGES.sh.min, max: LIMIT_RANGES.sh.max },
}
const SHARED_GAPS = {
  ot: OVERHEAT_CLEAR_GAP_C,
  lo: LOW_OUTPUT_CLEAR_FACTOR,
  sh: SHADING_CLEAR_GAP_PCT,
}

describe('limits.h matches the shared limits (AC-2)', () => {
  it('defaults', () => {
    expect(defaultLimits(LIMITS_H)).toEqual(BOARD_DEFAULT_LIMITS)
  })

  it('ranges', () => {
    expect(rangesOf(LIMITS_H)).toEqual(SHARED_RANGES)
  })

  it('clear gaps', () => {
    expect(clearGapsOf(LIMITS_H)).toEqual(SHARED_GAPS)
  })

  it('fails when limits.h drifts', () => {
    const drifted = LIMITS_H.replace(/LIMITS = \{50\.0f/, 'LIMITS = {55.0f')
      .replace('OVERHEAT_MAX_C = 80.0f', 'OVERHEAT_MAX_C = 85.0f')
      .replace('SHADING_CLEAR_GAP_PCT = 5.0f', 'SHADING_CLEAR_GAP_PCT = 6.0f')
    expect(drifted).not.toBe(LIMITS_H)
    expect(defaultLimits(drifted)).not.toEqual(BOARD_DEFAULT_LIMITS)
    expect(rangesOf(drifted)).not.toEqual(SHARED_RANGES)
    expect(clearGapsOf(drifted)).not.toEqual(SHARED_GAPS)
  })
})
