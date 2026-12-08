// The offline timer edge (spec 0002; spec 0006, assumption 1). It ticks every
// 5 s against the board's last seen time held in memory (loaded at boot, moved
// by every POST), so it touches the database only when the board looks silent:
// Neon can still suspend while nothing is happening. The store then checks
// again under the board lock before it opens `offline`.
import type { BoardStatus } from '@solar/shared'
import type { LiveHub } from '../live/hub.ts'
import type { Log } from '../log.ts'
import type { PushDispatcher } from '../push/dispatch.ts'
import type { Store } from '../readings/store.ts'
import { OFFLINE_TICK_MS, planOffline } from './offline.ts'

export type OfflineTimerDeps = {
  readonly store: Pick<Store, 'tickOffline'>
  readonly push: PushDispatcher
  readonly live: LiveHub
  readonly now: () => Date
  readonly log: Log
  /** Read on every tick, so a save changes the window at once (spec 0014, AC-9). */
  readonly offlineAfterS: () => number
  readonly bootAt: Date
}

/** What the timer remembers of the board between ticks. */
export type BoardSeen = { readonly lastSeenAt: Date | null; readonly offlineOpen: boolean }

/** Offline is open exactly when a reading was seen and the board is not online (spec 0002). */
export const seenFrom = (board: BoardStatus): BoardSeen => ({
  lastSeenAt: board.lastSeenAt === null ? null : new Date(board.lastSeenAt),
  offlineOpen: !board.online && board.lastSeenAt !== null,
})

/** One tick, exported so tests drive it by hand. Never throws. */
export const runOfflineTick = async (deps: OfflineTimerDeps, seen: BoardSeen): Promise<void> => {
  const now = deps.now()
  const offlineAfterS = deps.offlineAfterS()
  const due = planOffline({
    now,
    bootAt: deps.bootAt,
    offlineAfterS,
    lastSeenAt: seen.lastSeenAt,
    lastDemo: false,
    offlineOpen: seen.offlineOpen,
  })
  // Fresh board, nothing seen yet, or already offline: no database call.
  if (due === null) return
  try {
    const opened = await deps.store.tickOffline({
      now,
      bootAt: deps.bootAt,
      offlineAfterS,
    })
    if (opened === null) return
    deps.log.info('board offline', { faultId: opened.fault.id, silentS: opened.fault.triggerValue })
    deps.live.publish({ event: 'fault', data: opened.fault })
    deps.live.publishBoard(opened.board)
    void deps.push.dispatch([{ kind: 'started', fault: opened.fault }])
  } catch (error) {
    deps.log.error('offline tick failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Starts ticking from `initial` (the board at boot); returns the stop function
 * for shutdown. Ticks never overlap.
 */
export const startOfflineTimer = (deps: OfflineTimerDeps, initial: BoardStatus): (() => void) => {
  const state: { running: boolean; seen: BoardSeen } = { running: false, seen: seenFrom(initial) }
  const unwatch = deps.live.watchBoard((board) => {
    state.seen = seenFrom(board)
  })
  const interval = setInterval(() => {
    if (state.running) return
    state.running = true
    void runOfflineTick(deps, state.seen).finally(() => {
      state.running = false
    })
  }, OFFLINE_TICK_MS)
  return () => {
    clearInterval(interval)
    unwatch()
  }
}
