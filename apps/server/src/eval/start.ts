// Can this run start now, and with which fields? (spec 0012, AC-3, AC-4,
// AC-5). Pure: each store loads the context under its lock, calls this, and
// writes what it returns.
import {
  err,
  nextDemoStep,
  ok,
  sameLimits,
  trialWindows,
  type EvalConflictReason,
  type EvalRunDto,
  type EvalRunStart,
  type EvalSessionDto,
  type FaultDto,
  type FaultType,
  type Limits,
  type QuietScenario,
  type Result,
} from '@solar/shared'
import { findMatch } from './score.ts'

export type StartContext = {
  readonly session: EvalSessionDto | null
  readonly openRun: EvalRunDto | null
  /** Faults with `cleared_at` null. */
  readonly openFaults: readonly FaultDto[]
  readonly boardLimits: Limits | null
  /** `board_state.last_demo`. */
  readonly lastDemo: boolean
  /** The latest reading's `dark` flag (false with no reading). */
  readonly latestDark: boolean
  /** Faults opened during the session, to score the previous demo step. */
  readonly sessionFaults: readonly FaultDto[]
}

/** The run row to insert; `startedAt` is the mark. */
export type NewRun = {
  readonly sessionId: number
  readonly kind: 'trial' | 'quiet'
  readonly expectedType: FaultType | null
  readonly demo: boolean | null
  readonly method: string | null
  readonly chainFrom: number | null
  readonly quietScenario: QuietScenario | null
  readonly windowS: number | null
  readonly clearWindowS: number | null
  readonly startedAt: Date
  readonly note: string | null
}

export type StartPlan = {
  readonly run: NewRun
  /** A chained start ends (and restores) the previous demo trial at the same mark. */
  readonly endPrevious: number | null
}

export type StartRefusal =
  | {
      readonly kind: 'conflict'
      readonly reason: EvalConflictReason
      readonly faultIds?: readonly number[]
    }
  | { readonly kind: 'invalid'; readonly message: string }

const conflict = (reason: EvalConflictReason, faultIds?: readonly number[]): StartRefusal =>
  faultIds === undefined ? { kind: 'conflict', reason } : { kind: 'conflict', reason, faultIds }

export const planRunStart = (
  ctx: StartContext,
  body: EvalRunStart,
  now: Date,
): Result<StartPlan, StartRefusal> => {
  const { session, openRun } = ctx
  if (session === null) return err(conflict('no_session'))

  const chainFrom = body.kind === 'trial' ? (body.chainFrom ?? null) : null
  const previous = chainFrom === null ? null : openRun

  if (chainFrom === null && openRun !== null) return err(conflict('run_open'))
  if (!sameLimits(ctx.boardLimits, session.limits)) return err(conflict('limits_changed'))

  // A chained demo start: the previous step must be this session's open,
  // detected demo trial, and this must be the next step (AC-5).
  const previousMatch = (() => {
    if (chainFrom === null || body.kind !== 'trial') return ok(null)
    if (
      previous === null ||
      previous.id !== chainFrom ||
      previous.sessionId !== session.id ||
      previous.kind !== 'trial' ||
      previous.demo !== true ||
      previous.expectedType === null
    ) {
      return err(conflict('chain_broken'))
    }
    const match = findMatch(previous, ctx.sessionFaults)
    if (match === null) return err(conflict('chain_broken'))
    if (body.expectedType !== nextDemoStep(previous.expectedType)) {
      return err<StartRefusal>({
        kind: 'invalid',
        message: `the step after ${previous.expectedType} is ${nextDemoStep(previous.expectedType) ?? 'none (long press to end)'}`,
      })
    }
    return ok(match)
  })()
  if (!previousMatch.ok) return previousMatch

  // Clean start (AC-4): nothing open, except the previous step of a chain.
  const blocking = ctx.openFaults.filter((f) => f.id !== previousMatch.value?.id)
  if (blocking.length > 0) {
    return err(
      conflict(
        'fault_open',
        blocking.map((f) => f.id).toSorted((a, b) => a - b),
      ),
    )
  }
  if (chainFrom === null && ctx.lastDemo) return err(conflict('demo_on'))

  if (body.kind === 'quiet') {
    return ok({
      endPrevious: null,
      run: {
        sessionId: session.id,
        kind: 'quiet',
        expectedType: null,
        demo: null,
        method: null,
        chainFrom: null,
        quietScenario: body.quietScenario,
        windowS: null,
        clearWindowS: null,
        startedAt: now,
        note: body.note ?? null,
      },
    })
  }

  // The Uno skips demo shading at night (spec 0009); night never blocks a real trial.
  if (body.demo && ctx.latestDark) return err(conflict('dark'))

  const { windowS, clearWindowS } = trialWindows(body.expectedType, session.offlineAfterS)
  return ok({
    endPrevious: chainFrom,
    run: {
      sessionId: session.id,
      kind: 'trial',
      expectedType: body.expectedType,
      // An offline trial is never demo (the schema refuses demo offline).
      demo: body.demo,
      method: body.method,
      chainFrom,
      quietScenario: null,
      windowS,
      clearWindowS,
      startedAt: now,
      note: body.note ?? null,
    },
  })
}
