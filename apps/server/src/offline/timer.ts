// The offline timer edge (spec 0002; spec 0006, assumption 1): ticks every 5 s,
// asks the store to open `offline` under the board lock, then streams and pushes.
import type { LiveHub } from '../live/hub.ts'
import type { Log } from '../log.ts'
import type { PushDispatcher } from '../push/dispatch.ts'
import type { Store } from '../readings/store.ts'
import { OFFLINE_TICK_MS } from './offline.ts'

export type OfflineTimerDeps = {
  readonly store: Pick<Store, 'tickOffline'>
  readonly push: PushDispatcher
  readonly live: LiveHub
  readonly now: () => Date
  readonly log: Log
  readonly offlineAfterS: number
  readonly bootAt: Date
}

/** One tick, exported so tests drive it by hand. Never throws. */
export const runOfflineTick = async (deps: OfflineTimerDeps): Promise<void> => {
  try {
    const opened = await deps.store.tickOffline({
      now: deps.now(),
      bootAt: deps.bootAt,
      offlineAfterS: deps.offlineAfterS,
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

/** Starts ticking; returns the stop function for shutdown. Ticks never overlap. */
export const startOfflineTimer = (deps: OfflineTimerDeps): (() => void) => {
  const state: { running: boolean } = { running: false }
  const interval = setInterval(() => {
    if (state.running) return
    state.running = true
    void runOfflineTick(deps).finally(() => {
      state.running = false
    })
  }, OFFLINE_TICK_MS)
  return () => clearInterval(interval)
}
