// The boot push (spec 0005, AC-8): a fault still open, opened in the last 5
// minutes, with no accepted push, gets its "started" push when the server boots.
import type { Log } from '../log.ts'
import type { Store } from '../readings/store.ts'
import type { PushDispatcher } from './dispatch.ts'

export const BOOT_PUSH_WINDOW_MS = 5 * 60_000

export type BootPushDeps = {
  readonly store: Pick<Store, 'faultsAwaitingPush'>
  readonly push: PushDispatcher
  readonly now: () => Date
  readonly log: Log
}

/** Never throws: a failure is logged, and the server keeps running. */
export const bootPush = async (deps: BootPushDeps): Promise<void> => {
  const { store, push, now, log } = deps
  try {
    const since = new Date(now().getTime() - BOOT_PUSH_WINDOW_MS)
    const waiting = await store.faultsAwaitingPush(since)
    if (waiting.length === 0) return
    log.info('boot push', { faults: waiting.map((fault) => fault.id) })
    await push.dispatch(waiting.map((fault) => ({ kind: 'started' as const, fault })))
  } catch (error) {
    log.error('boot push failed', { error: error instanceof Error ? error.message : String(error) })
  }
}
