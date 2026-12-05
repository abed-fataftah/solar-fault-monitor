// The evaluation's database edge (spec 0012). `EvalStore` is what the routes
// see; `createDbEvalStore` is the Drizzle implementation and
// `createMemoryEvalStore` (memory-store.ts) the one route tests use.
import {
  EARLY_GRACE_MS,
  err,
  ok,
  type EvalInvalidate,
  type EvalRunDto,
  type EvalRunStart,
  type EvalSessionDto,
  type EvalSessionStart,
  type FaultDto,
  type PushReceiptBody,
  type PushReceiptDto,
  type PushSendDto,
  type Result,
} from '@solar/shared'
import { and, asc, desc, eq, gte, inArray, isNull, lte } from 'drizzle-orm'
import type { Db } from '../db/client.ts'
import {
  boardState,
  evalRuns,
  evalSessions,
  faults,
  pushReceipts,
  pushSends,
  pushSubscriptions,
  readings,
  settings,
  type EvalSessionRow,
} from '../db/schema.ts'
import { toFaultDto } from '../readings/dto.ts'
import { pgErrorCode } from '../readings/store.ts'
import { toReceiptDto, toRunDto, toSendDto, toSessionDto } from './dto.ts'
import { planRunStart, type StartRefusal } from './start.ts'

/** Everything `score.ts` needs for the runs of one session. */
export type SessionData = {
  readonly session: EvalSessionDto
  readonly runs: readonly EvalRunDto[]
  readonly faults: readonly FaultDto[]
  readonly sends: readonly PushSendDto[]
  readonly receipts: readonly PushReceiptDto[]
}

export type RunChange = 'not_found' | 'run_not_open' | 'run_open' | 'invalid'

export type EvalStore = {
  readonly openSession: (
    body: EvalSessionStart,
    now: Date,
  ) => Promise<Result<EvalSessionDto, 'session_open'>>
  readonly endSession: (
    id: number,
    now: Date,
  ) => Promise<Result<EvalSessionDto, 'not_found' | 'run_open'>>
  readonly excludeSession: (
    id: number,
    excluded: boolean,
    reason: string | null,
  ) => Promise<Result<EvalSessionDto, 'not_found' | 'session_open'>>
  /** Newest first. */
  readonly listSessions: () => Promise<readonly EvalSessionDto[]>
  /** The open session's data, or null. */
  readonly openSessionData: () => Promise<SessionData | null>
  readonly sessionData: (sessionId: number) => Promise<SessionData | null>
  readonly runSessionId: (runId: number) => Promise<number | null>
  readonly startRun: (body: EvalRunStart, now: Date) => Promise<Result<EvalRunDto, StartRefusal>>
  readonly restoreRun: (id: number, now: Date) => Promise<Result<EvalRunDto, RunChange>>
  readonly endRun: (
    id: number,
    aborted: boolean,
    now: Date,
  ) => Promise<Result<EvalRunDto, RunChange>>
  readonly invalidateRun: (
    id: number,
    body: EvalInvalidate,
  ) => Promise<Result<EvalRunDto, RunChange>>
  /** Records a receipt when the gate passes (AC-10); true when a row was written. */
  readonly recordReceipt: (body: PushReceiptBody, now: Date) => Promise<boolean>
}

const UNIQUE_VIOLATION = '23505'

/** Faults that can matter to a session: opened from its first grace to its end. */
export const sessionFaultRange = (
  session: EvalSessionDto,
): { readonly from: Date; readonly to: Date | null } => ({
  from: new Date(Date.parse(session.startedAt) - EARLY_GRACE_MS),
  to: session.endedAt === null ? null : new Date(session.endedAt),
})

export const createDbEvalStore = (db: Db): EvalStore => {
  type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
  type Reader = Db | Tx

  const loadSessionData = async (q: Reader, row: EvalSessionRow): Promise<SessionData> => {
    const session = toSessionDto(row)
    const { from, to } = sessionFaultRange(session)
    const [runRows, faultRows] = await Promise.all([
      q.select().from(evalRuns).where(eq(evalRuns.sessionId, row.id)).orderBy(asc(evalRuns.id)),
      q
        .select()
        .from(faults)
        .where(and(gte(faults.openedAt, from), to === null ? undefined : lte(faults.openedAt, to)))
        .orderBy(asc(faults.id)),
    ])
    const faultIds = faultRows.map((f) => f.id)
    const [sendRows, receiptRows] =
      faultIds.length === 0
        ? [[], []]
        : await Promise.all([
            q
              .select()
              .from(pushSends)
              .where(inArray(pushSends.faultId, faultIds))
              .orderBy(asc(pushSends.id)),
            q
              .select()
              .from(pushReceipts)
              .where(inArray(pushReceipts.faultId, faultIds))
              .orderBy(asc(pushReceipts.id)),
          ])
    return {
      session,
      runs: runRows.map(toRunDto),
      faults: faultRows.map(toFaultDto),
      sends: sendRows.map(toSendDto),
      receipts: receiptRows.map(toReceiptDto),
    }
  }

  const sessionById = async (q: Reader, id: number) => {
    const [row] = await q.select().from(evalSessions).where(eq(evalSessions.id, id)).limit(1)
    return row
  }
  const runById = async (q: Reader, id: number) => {
    const [row] = await q.select().from(evalRuns).where(eq(evalRuns.id, id)).limit(1)
    return row
  }

  /** Serializes every eval write behind the same board lock readings use. */
  const lockBoard = (tx: Tx) =>
    tx.select({ id: boardState.id }).from(boardState).where(eq(boardState.id, 1)).for('update')

  return {
    openSession: async (body, now) => {
      try {
        return await db.transaction(async (tx) => {
          const [[board], [setting]] = await Promise.all([
            tx.select().from(boardState).where(eq(boardState.id, 1)).limit(1),
            tx.select().from(settings).where(eq(settings.id, 1)).limit(1),
          ])
          const [row] = await tx
            .insert(evalSessions)
            .values({
              label: body.label,
              note: body.note ?? null,
              startedAt: now,
              limits: board?.limits ?? null,
              offlineAfterS: setting?.offlineAfterS ?? 30,
            })
            .returning()
          if (row === undefined) throw new Error('session insert returned no row')
          return ok(toSessionDto(row))
        })
      } catch (error) {
        if (pgErrorCode(error) === UNIQUE_VIOLATION) return err('session_open' as const)
        throw error
      }
    },

    endSession: (id, now) =>
      db.transaction(async (tx) => {
        await lockBoard(tx)
        const row = await sessionById(tx, id)
        if (row === undefined) return err('not_found' as const)
        if (row.endedAt !== null) return ok(toSessionDto(row))
        const [open] = await tx
          .select({ id: evalRuns.id })
          .from(evalRuns)
          .where(and(eq(evalRuns.sessionId, id), isNull(evalRuns.endedAt)))
          .limit(1)
        if (open !== undefined) return err('run_open' as const)
        const [ended] = await tx
          .update(evalSessions)
          .set({ endedAt: now })
          .where(eq(evalSessions.id, id))
          .returning()
        return ok(toSessionDto(ended ?? row))
      }),

    excludeSession: async (id, excluded, reason) => {
      const row = await sessionById(db, id)
      if (row === undefined) return err('not_found' as const)
      if (row.endedAt === null) return err('session_open' as const)
      const [updated] = await db
        .update(evalSessions)
        .set({ excluded, excludeReason: excluded ? reason : null })
        .where(eq(evalSessions.id, id))
        .returning()
      return ok(toSessionDto(updated ?? row))
    },

    listSessions: async () => {
      const rows = await db.select().from(evalSessions).orderBy(desc(evalSessions.id))
      return rows.map(toSessionDto)
    },

    openSessionData: async () => {
      const [row] = await db
        .select()
        .from(evalSessions)
        .where(isNull(evalSessions.endedAt))
        .limit(1)
      return row === undefined ? null : loadSessionData(db, row)
    },

    sessionData: async (sessionId) => {
      const row = await sessionById(db, sessionId)
      return row === undefined ? null : loadSessionData(db, row)
    },

    runSessionId: async (runId) => (await runById(db, runId))?.sessionId ?? null,

    startRun: async (body, now) => {
      try {
        return await db.transaction(async (tx) => {
          await lockBoard(tx)
          const [sessionRow] = await tx
            .select()
            .from(evalSessions)
            .where(isNull(evalSessions.endedAt))
            .limit(1)
          const data = sessionRow === undefined ? null : await loadSessionData(tx, sessionRow)
          const [[board], [latest], openRows] = await Promise.all([
            tx.select().from(boardState).where(eq(boardState.id, 1)).limit(1),
            tx.select({ dark: readings.dark }).from(readings).orderBy(desc(readings.id)).limit(1),
            tx.select().from(faults).where(isNull(faults.clearedAt)),
          ])
          const plan = planRunStart(
            {
              session: data?.session ?? null,
              openRun: data?.runs.find((r) => r.endedAt === null) ?? null,
              openFaults: openRows.map(toFaultDto),
              boardLimits: board?.limits ?? null,
              lastDemo: board?.lastDemo ?? false,
              latestDark: latest?.dark ?? false,
              sessionFaults: data?.faults ?? [],
            },
            body,
            now,
          )
          if (!plan.ok) return plan
          if (plan.value.endPrevious !== null) {
            await tx
              .update(evalRuns)
              .set({ restoredAt: now, endedAt: now })
              .where(eq(evalRuns.id, plan.value.endPrevious))
          }
          const [row] = await tx.insert(evalRuns).values(plan.value.run).returning()
          if (row === undefined) throw new Error('run insert returned no row')
          return ok(toRunDto(row))
        })
      } catch (error) {
        // Two starts raced past the check: the partial unique index caught it.
        if (pgErrorCode(error) === UNIQUE_VIOLATION) {
          return err<StartRefusal>({ kind: 'conflict', reason: 'run_open' })
        }
        throw error
      }
    },

    restoreRun: (id, now) =>
      db.transaction(async (tx) => {
        await lockBoard(tx)
        const row = await runById(tx, id)
        if (row === undefined) return err('not_found' as const)
        if (row.endedAt !== null) return err('run_not_open' as const)
        if (row.kind !== 'trial' || row.restoredAt !== null) return err('invalid' as const)
        const [updated] = await tx
          .update(evalRuns)
          .set({ restoredAt: now })
          .where(eq(evalRuns.id, id))
          .returning()
        return ok(toRunDto(updated ?? row))
      }),

    endRun: (id, aborted, now) =>
      db.transaction(async (tx) => {
        await lockBoard(tx)
        const row = await runById(tx, id)
        if (row === undefined) return err('not_found' as const)
        if (row.endedAt !== null) return err('run_not_open' as const)
        const [updated] = await tx
          .update(evalRuns)
          .set({ endedAt: now, aborted })
          .where(eq(evalRuns.id, id))
          .returning()
        return ok(toRunDto(updated ?? row))
      }),

    invalidateRun: async (id, body) => {
      const row = await runById(db, id)
      if (row === undefined) return err('not_found' as const)
      if (row.endedAt === null) return err('run_open' as const)
      const set =
        'valid' in body
          ? { invalid: false, invalidReason: null }
          : { invalid: true, invalidReason: body.reason }
      const [updated] = await db.update(evalRuns).set(set).where(eq(evalRuns.id, id)).returning()
      return ok(toRunDto(updated ?? row))
    },

    recordReceipt: async (body, now) => {
      const [[session], [fault], [sub]] = await Promise.all([
        db
          .select({ id: evalSessions.id })
          .from(evalSessions)
          .where(isNull(evalSessions.endedAt))
          .limit(1),
        db.select({ id: faults.id }).from(faults).where(eq(faults.id, body.faultId)).limit(1),
        db
          .select({ id: pushSubscriptions.id, platform: pushSubscriptions.platform })
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.endpoint, body.endpoint))
          .limit(1),
      ])
      if (session === undefined || fault === undefined || sub === undefined) return false
      const inserted = await db
        .insert(pushReceipts)
        .values({
          faultId: fault.id,
          subscriptionId: sub.id,
          event: body.event,
          platform: sub.platform,
          receivedAt: now,
        })
        .onConflictDoNothing({
          target: [pushReceipts.faultId, pushReceipts.subscriptionId, pushReceipts.event],
        })
        .returning({ id: pushReceipts.id })
      return inserted.length > 0
    },
  }
}
