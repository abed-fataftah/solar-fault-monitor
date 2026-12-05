// Adjustable limits (spec 0014). The three board limits you can change from
// the app, their ranges, steps and decimals, and the pure rules both sides use
// to decide what to send down and what the app shows. The Uno mirrors the
// defaults, ranges and clear gaps in firmware/uno/include/limits.h, and a drift
// check in apps/server/src/limits/limits-drift.test.ts fails CI when the two part.
import { z } from 'zod'
import type { Limits } from '../readings/readings'
import { roundTo } from '../round'

/** The board limits the app can change, in `L` line order. `pc` and `dk` stay in `limits.h`. */
export const BOARD_LIMIT_KEYS = ['ot', 'lo', 'sh'] as const
export type BoardLimitKey = (typeof BOARD_LIMIT_KEYS)[number]

export type LimitRange = { readonly min: number; readonly max: number; readonly step: number }

export const LIMIT_RANGES = {
  ot: { min: 30, max: 80, step: 0.5 },
  lo: { min: 0.5, max: 20, step: 0.05 },
  sh: { min: 15, max: 54, step: 1 },
  offlineAfterS: { min: 10, max: 600, step: 1 },
} as const satisfies Readonly<Record<BoardLimitKey | 'offlineAfterS', LimitRange>>

/** Decimals each board limit is printed with on the `C` and `L` lines. */
export const LIMIT_DECIMALS = { ot: 1, lo: 2, sh: 0 } as const satisfies Readonly<
  Record<BoardLimitKey, number>
>

/** `LIMITS` in `limits.h`: what the Uno uses until the app sets something. */
export const BOARD_DEFAULT_LIMITS = { ot: 50, lo: 2.5, sh: 30 } as const satisfies Readonly<
  Record<BoardLimitKey, number>
>
export const OFFLINE_AFTER_S_DEFAULT = 30

// Clear points, mirroring `limits.h`: each fault clears a little past its limit.
export const OVERHEAT_CLEAR_GAP_C = 4
export const LOW_OUTPUT_CLEAR_FACTOR = 1.2
export const SHADING_CLEAR_GAP_PCT = 5

/** Where a fault opened at `value` clears: below it for overheat, above it for the other two. */
export const clearPoint = (key: BoardLimitKey, value: number): number => {
  switch (key) {
    case 'ot':
      return value - OVERHEAT_CLEAR_GAP_C
    case 'lo':
      return value * LOW_OUTPUT_CLEAR_FACTOR
    case 'sh':
      return value + SHADING_CLEAR_GAP_PCT
    default: {
      const unhandled: never = key
      throw new Error(`Unhandled limit key: ${String(unhandled)}`)
    }
  }
}

/** True when `value` sits on a whole number of `step`s (2.55 on 0.05 yes, 2.53 no). */
export const onStep = (value: number, step: number): boolean =>
  Math.abs(value / step - Math.round(value / step)) < 1e-6

const limitField = (range: LimitRange) =>
  z
    .number()
    .min(range.min)
    .max(range.max)
    .refine((value) => onStep(value, range.step), `must be a multiple of ${range.step}`)

export const BoardLimitsSchema = z.object({
  ot: z.number(),
  lo: z.number(),
  sh: z.number(),
})
export type BoardLimits = z.infer<typeof BoardLimitsSchema>

/** `PUT /api/limits` body: all four values, each in range and on its step. */
export const LimitsPutSchema = z.object({
  ot: limitField(LIMIT_RANGES.ot),
  lo: limitField(LIMIT_RANGES.lo),
  sh: limitField(LIMIT_RANGES.sh),
  offlineAfterS: z
    .number()
    .int()
    .min(LIMIT_RANGES.offlineAfterS.min)
    .max(LIMIT_RANGES.offlineAfterS.max),
})
export type LimitsPut = z.infer<typeof LimitsPutSchema>

/** `GET /api/limits`, the `PUT` answer and the SSE `limits` event. */
export const LimitsViewSchema = z.object({
  /** The limits set from the app; null until the first save (the board's own limits rule). */
  set: BoardLimitsSchema.nullable(),
  offlineAfterS: z.number().int(),
  updatedAt: z.iso.datetime().nullable(),
})
export type LimitsView = z.infer<typeof LimitsViewSchema>

/** Each board limit rounded to its decimals (Postgres `real` reads 2.55 back as 2.5499999). */
export const roundBoardLimits = (limits: BoardLimits): BoardLimits => ({
  ot: roundTo(limits.ot, LIMIT_DECIMALS.ot),
  lo: roundTo(limits.lo, LIMIT_DECIMALS.lo),
  sh: roundTo(limits.sh, LIMIT_DECIMALS.sh),
})

/** Same value once both are rounded to the key's decimals; a missing report never matches. */
export const sameBoardLimit = (
  key: BoardLimitKey,
  set: number,
  reported: number | undefined,
): boolean =>
  reported !== undefined &&
  roundTo(set, LIMIT_DECIMALS[key]) === roundTo(reported, LIMIT_DECIMALS[key])

/**
 * What the next post answer carries down to the board: the set limits while
 * any of the three is missing from the board's report or differs from it,
 * else null (spec 0014, AC-5). Stateless, so a lost line heals on the next post.
 */
export const limitsToSend = (
  set: BoardLimits | null,
  reported: Limits | null,
): BoardLimits | null => {
  if (set === null) return null
  const differs = BOARD_LIMIT_KEYS.some((key) => !sameBoardLimit(key, set[key], reported?.[key]))
  return differs ? roundBoardLimits(set) : null
}

export const LIMIT_STATUSES = ['applied', 'waiting', 'offline', 'not_taken'] as const
export type LimitStatus = (typeof LIMIT_STATUSES)[number]

/** How long an online board may take before the badge says it hasn't taken a limit. */
export const NOT_TAKEN_AFTER_MS = 2 * 60_000

export type LimitStatusInput = {
  readonly key: BoardLimitKey
  /** `set[key]`, or null when nothing is set from the app. */
  readonly set: number | null
  /** `board.limits?.[key]`: what the Uno last reported. */
  readonly reported: number | undefined
  readonly online: boolean
  /** The later of `updatedAt` and when the app last saw the board come online. */
  readonly since: Date | null
  readonly now: Date
}

/** The badge beside one board limit (spec 0014, AC-11). */
export const limitStatus = (input: LimitStatusInput): LimitStatus => {
  const { key, set, reported, online, since, now } = input
  if (set === null || sameBoardLimit(key, set, reported)) return 'applied'
  if (!online) return 'offline'
  const late = since !== null && now.getTime() - since.getTime() > NOT_TAKEN_AFTER_MS
  return late ? 'not_taken' : 'waiting'
}
