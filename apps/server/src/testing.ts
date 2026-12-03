// Test helpers shared by the server suites. Never imported by index.ts.
import type { Log } from './log.ts'
import type { PushEvent } from './push/types.ts'
import type { PushDispatcher } from './push/dispatch.ts'

export const silentLog: Log = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

/** A dispatcher that only records what it was asked to send. */
export const recordingPush = (): PushDispatcher & { readonly events: PushEvent[] } => {
  const events: PushEvent[] = []
  return {
    events,
    dispatch: async (batch) => {
      events.push(...batch)
    },
  }
}

/** A clock tests move by hand. */
export const manualClock = (start: string) => {
  const state = { time: new Date(start).getTime() }
  return {
    now: (): Date => new Date(state.time),
    advance: (ms: number): void => {
      state.time += ms
    },
  }
}
