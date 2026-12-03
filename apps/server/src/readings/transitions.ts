// Fault open and clear logic for every board fault (spec 0005, "State
// transitions"; spec 0002). Pure: the store loads the open faults inside its
// locked transaction, calls this, and writes the result.
import {
  BOARD_FAULT_BITS,
  activeFaults,
  decodeFlags,
  detectedAt,
  isWorse,
  metricValue,
  type BoardFaultType,
  type LimitKey,
  type Limits,
  type ReadingPost,
} from '@solar/shared'

/** An open fault row of a board type, as much as the plan needs. */
export type OpenFault = {
  readonly id: number
  readonly type: BoardFaultType
  readonly worstValue: number
}

export type NewFault = {
  readonly type: BoardFaultType
  readonly demo: boolean
  readonly triggerValue: number
  readonly limitValue: number | null
  readonly worstValue: number
  readonly detectedAt: Date
  readonly openedAt: Date
  readonly openReadingId: number
}

export type TransitionPlan = {
  readonly open: readonly NewFault[]
  readonly worse: readonly { readonly id: number; readonly worstValue: number }[]
  readonly clear: readonly { readonly id: number }[]
}

export type TransitionInput = {
  /** Open rows of board types, from the locked transaction. Never `offline`. */
  readonly openFaults: readonly OpenFault[]
  readonly post: ReadingPost
  readonly readingId: number
  readonly receivedAt: Date
  /** `board_state.limits` after this body's limits are saved. */
  readonly limits: Limits | null
}

/** The board limit key a fault type is compared against. Exhaustive. */
export const boardLimitKey = (type: BoardFaultType): LimitKey => {
  switch (type) {
    case 'overheat':
      return 'ot'
    case 'low_output':
      return 'lo'
    case 'panel_cut':
      return 'pc'
    case 'shading':
      return 'sh'
    default: {
      const unhandled: never = type
      throw new Error(`Unhandled fault type: ${String(unhandled)}`)
    }
  }
}

const EMPTY_PLAN: TransitionPlan = { open: [], worse: [], clear: [] }

const merge = (a: TransitionPlan, b: Partial<TransitionPlan>): TransitionPlan => ({
  open: [...a.open, ...(b.open ?? [])],
  worse: [...a.worse, ...(b.worse ?? [])],
  clear: [...a.clear, ...(b.clear ?? [])],
})

/**
 * One reading against the open faults: a newly set bit opens a fault, a bit
 * still set may raise `worst_value`, a bit now clear clears it.
 */
export const planTransitions = (input: TransitionInput): TransitionPlan => {
  const { openFaults, post, readingId, receivedAt, limits } = input
  const active = activeFaults(post)
  const { demo } = decodeFlags(post.flags)

  return BOARD_FAULT_BITS.reduce<TransitionPlan>((plan, type) => {
    const open = openFaults.find((fault) => fault.type === type)
    const set = active.find((fault) => fault.type === type)
    const value = metricValue(type, post)

    if (set !== undefined && open === undefined) {
      return merge(plan, {
        open: [
          {
            type,
            demo,
            triggerValue: value,
            limitValue: limits?.[boardLimitKey(type)] ?? null,
            worstValue: value,
            detectedAt: detectedAt(receivedAt, set.ageMs),
            openedAt: receivedAt,
            openReadingId: readingId,
          },
        ],
      })
    }
    if (set !== undefined && open !== undefined) {
      return isWorse(type, value, open.worstValue)
        ? merge(plan, { worse: [{ id: open.id, worstValue: value }] })
        : plan
    }
    if (set === undefined && open !== undefined) {
      return merge(plan, { clear: [{ id: open.id }] })
    }
    return plan
  }, EMPTY_PLAN)
}
