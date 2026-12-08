// "Board offline" (spec 0002, State transitions; spec 0006, assumption 1).
// Pure: the store calls this inside its locked transaction, with the values it
// read under the lock, and writes what it returns.

/** The offline timer's period (spec 0002). */
export const OFFLINE_TICK_MS = 5000

export type OfflineInput = {
  readonly now: Date
  /** When this server process started: no offline during the first window (spec 0001). */
  readonly bootAt: Date
  readonly offlineAfterS: number
  readonly lastSeenAt: Date | null
  readonly lastDemo: boolean
  readonly offlineOpen: boolean
}

/** The `offline` row to insert, with every value from spec 0002's Value sourcing table. */
export type NewOfflineFault = {
  readonly type: 'offline'
  readonly demo: boolean
  readonly triggerValue: number
  readonly limitValue: number
  readonly worstValue: number
  readonly detectedAt: Date
  readonly openedAt: Date
  readonly openReadingId: null
}

/** Opens `offline` when the board has been silent longer than the limit; else null. */
export const planOffline = (input: OfflineInput): NewOfflineFault | null => {
  const { now, bootAt, offlineAfterS, lastSeenAt, lastDemo, offlineOpen } = input
  const windowMs = offlineAfterS * 1000
  if (offlineOpen || lastSeenAt === null) return null
  if (now.getTime() - bootAt.getTime() < windowMs) return null

  const silentMs = now.getTime() - lastSeenAt.getTime()
  if (silentMs <= windowMs) return null

  const seconds = Math.floor(silentMs / 1000)
  return {
    type: 'offline',
    demo: lastDemo,
    triggerValue: seconds,
    limitValue: offlineAfterS,
    worstValue: seconds,
    detectedAt: new Date(lastSeenAt.getTime() + windowMs),
    openedAt: now,
    openReadingId: null,
  }
}
