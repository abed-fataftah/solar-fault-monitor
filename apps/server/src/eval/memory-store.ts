// An in memory `EvalStore` for route tests (spec 0012): the same planner and
// the same answers as the Drizzle store, over the readings memory state (its
// faults, board and push sends). Test only; never imported by index.ts.
import { err, ok, type EvalSessionDto } from '@solar/shared'
import type { EvalRunRow, EvalSessionRow, PushReceiptRow } from '../db/schema.ts'
import { toFaultDto } from '../readings/dto.ts'
import type { MemoryState } from '../readings/memory-store.ts'
import { toReceiptDto, toRunDto, toSendDto, toSessionDto } from './dto.ts'
import { planRunStart } from './start.ts'
import { sessionFaultRange, type EvalStore, type SessionData } from './store.ts'

export type EvalMemoryState = {
  sessions: readonly EvalSessionRow[]
  runs: readonly EvalRunRow[]
  receipts: readonly PushReceiptRow[]
  nextId: number
}

export const createMemoryEvalStore = (
  shared: MemoryState,
): { readonly store: EvalStore; readonly state: EvalMemoryState } => {
  const state: EvalMemoryState = { sessions: [], runs: [], receipts: [], nextId: 1 }
  const takeId = (): number => {
    const id = state.nextId
    state.nextId = id + 1
    return id
  }

  const dataOf = (row: EvalSessionRow): SessionData => {
    const session: EvalSessionDto = toSessionDto(row)
    const { from, to } = sessionFaultRange(session)
    const faults = shared.faults.filter(
      (f) => f.openedAt >= from && (to === null || f.openedAt <= to),
    )
    const ids = new Set(faults.map((f) => f.id))
    return {
      session,
      runs: state.runs.filter((r) => r.sessionId === row.id).map(toRunDto),
      faults: faults.map(toFaultDto),
      sends: shared.pushSends.filter((s) => ids.has(s.faultId)).map(toSendDto),
      receipts: state.receipts.filter((r) => ids.has(r.faultId)).map(toReceiptDto),
    }
  }

  const openSessionRow = () => state.sessions.find((s) => s.endedAt === null)
  const setRun = (id: number, change: Partial<EvalRunRow>): EvalRunRow => {
    state.runs = state.runs.map((r) => (r.id === id ? { ...r, ...change } : r))
    const row = state.runs.find((r) => r.id === id)
    if (row === undefined) throw new Error(`run ${id} vanished`)
    return row
  }
  const setSession = (id: number, change: Partial<EvalSessionRow>): EvalSessionRow => {
    state.sessions = state.sessions.map((s) => (s.id === id ? { ...s, ...change } : s))
    const row = state.sessions.find((s) => s.id === id)
    if (row === undefined) throw new Error(`session ${id} vanished`)
    return row
  }

  const store: EvalStore = {
    openSession: async (body, now) => {
      if (openSessionRow() !== undefined) return err('session_open' as const)
      const row: EvalSessionRow = {
        id: takeId(),
        label: body.label,
        note: body.note ?? null,
        startedAt: now,
        endedAt: null,
        limits: shared.board.limits,
        offlineAfterS: shared.offlineAfterS,
        excluded: false,
        excludeReason: null,
      }
      state.sessions = [...state.sessions, row]
      return ok(toSessionDto(row))
    },

    endSession: async (id, now) => {
      const row = state.sessions.find((s) => s.id === id)
      if (row === undefined) return err('not_found' as const)
      if (row.endedAt !== null) return ok(toSessionDto(row))
      if (state.runs.some((r) => r.sessionId === id && r.endedAt === null)) {
        return err('run_open' as const)
      }
      return ok(toSessionDto(setSession(id, { endedAt: now })))
    },

    excludeSession: async (id, excluded, reason) => {
      const row = state.sessions.find((s) => s.id === id)
      if (row === undefined) return err('not_found' as const)
      if (row.endedAt === null) return err('session_open' as const)
      return ok(toSessionDto(setSession(id, { excluded, excludeReason: excluded ? reason : null })))
    },

    listSessions: async () => state.sessions.toSorted((a, b) => b.id - a.id).map(toSessionDto),

    openSessionData: async () => {
      const row = openSessionRow()
      return row === undefined ? null : dataOf(row)
    },

    sessionData: async (sessionId) => {
      const row = state.sessions.find((s) => s.id === sessionId)
      return row === undefined ? null : dataOf(row)
    },

    runSessionId: async (runId) => state.runs.find((r) => r.id === runId)?.sessionId ?? null,

    startRun: async (body, now) => {
      const sessionRow = openSessionRow()
      const data = sessionRow === undefined ? null : dataOf(sessionRow)
      const plan = planRunStart(
        {
          session: data?.session ?? null,
          openRun: data?.runs.find((r) => r.endedAt === null) ?? null,
          openFaults: shared.faults.filter((f) => f.clearedAt === null).map(toFaultDto),
          boardLimits: shared.board.limits,
          lastDemo: shared.board.lastDemo,
          latestDark: shared.readings.at(-1)?.dark ?? false,
          sessionFaults: data?.faults ?? [],
        },
        body,
        now,
      )
      if (!plan.ok) return plan
      if (plan.value.endPrevious !== null) {
        setRun(plan.value.endPrevious, { restoredAt: now, endedAt: now })
      }
      const row: EvalRunRow = {
        ...plan.value.run,
        id: takeId(),
        restoredAt: null,
        endedAt: null,
        aborted: false,
        invalid: false,
        invalidReason: null,
      }
      state.runs = [...state.runs, row]
      return ok(toRunDto(row))
    },

    restoreRun: async (id, now) => {
      const row = state.runs.find((r) => r.id === id)
      if (row === undefined) return err('not_found' as const)
      if (row.endedAt !== null) return err('run_not_open' as const)
      if (row.kind !== 'trial' || row.restoredAt !== null) return err('invalid' as const)
      return ok(toRunDto(setRun(id, { restoredAt: now })))
    },

    endRun: async (id, aborted, now) => {
      const row = state.runs.find((r) => r.id === id)
      if (row === undefined) return err('not_found' as const)
      if (row.endedAt !== null) return err('run_not_open' as const)
      return ok(toRunDto(setRun(id, { endedAt: now, aborted })))
    },

    invalidateRun: async (id, body) => {
      const row = state.runs.find((r) => r.id === id)
      if (row === undefined) return err('not_found' as const)
      if (row.endedAt === null) return err('run_open' as const)
      const change =
        'valid' in body
          ? { invalid: false, invalidReason: null }
          : { invalid: true, invalidReason: body.reason }
      return ok(toRunDto(setRun(id, change)))
    },

    recordReceipt: async (body, now) => {
      const sub = shared.subscriptions.find((s) => s.endpoint === body.endpoint)
      const fault = shared.faults.find((f) => f.id === body.faultId)
      if (openSessionRow() === undefined || fault === undefined || sub === undefined) return false
      const repeat = state.receipts.some(
        (r) => r.faultId === fault.id && r.subscriptionId === sub.id && r.event === body.event,
      )
      if (repeat) return false
      state.receipts = [
        ...state.receipts,
        {
          id: takeId(),
          faultId: fault.id,
          subscriptionId: sub.id,
          event: body.event,
          platform: sub.platform,
          receivedAt: now,
        },
      ]
      return true
    },
  }
  return { store, state }
}
