// Daily prune (spec 0002, AC-9): deletes readings older than
// settings.retention_days, and never one that a fault links to.
import { and, eq, lt, notExists, or, sql } from 'drizzle-orm'
import type { Db } from '../db/client.ts'
import { faults, readings, settings } from '../db/schema.ts'
import type { Log } from '../log.ts'

const DAY_MS = 86_400_000
export const PRUNE_FIRST_DELAY_MS = 5 * 60_000
export const PRUNE_EVERY_MS = DAY_MS

/** Readings received before this moment are old enough to delete. */
export const pruneCutoff = (now: Date, retentionDays: number): Date =>
  new Date(now.getTime() - retentionDays * DAY_MS)

/** The delete statement, built but not run. The FK `restrict` backs up the `not exists`. */
export const pruneReadingsQuery = (db: Db, cutoff: Date) =>
  db.delete(readings).where(
    and(
      lt(readings.receivedAt, cutoff),
      notExists(
        db
          .select({ one: sql`1` })
          .from(faults)
          .where(or(eq(faults.openReadingId, readings.id), eq(faults.clearReadingId, readings.id))),
      ),
    ),
  )

/** Reads the retention setting, deletes, and returns how many rows went. */
export const runPrune = async (db: Db, now: Date): Promise<number> => {
  const [row] = await db.select({ retentionDays: settings.retentionDays }).from(settings).limit(1)
  if (!row) throw new Error('settings row missing: run the migrations')
  const deleted = await pruneReadingsQuery(db, pruneCutoff(now, row.retentionDays)).returning({
    id: readings.id,
  })
  return deleted.length
}

/** Timer edge: 5 min after boot, then every 24 h. Returns a stop function for shutdown. */
export const startPruneTimer = (db: Db, log: Log, clock: () => Date = () => new Date()) => {
  const tick = async (): Promise<void> => {
    try {
      const deleted = await runPrune(db, clock())
      log.info('prune done', { deleted })
    } catch (error) {
      log.error('prune failed', { error: error instanceof Error ? error.message : String(error) })
    }
  }
  const timers: { interval?: NodeJS.Timeout } = {}
  const first = setTimeout(() => {
    void tick()
    timers.interval = setInterval(() => void tick(), PRUNE_EVERY_MS)
  }, PRUNE_FIRST_DELAY_MS)
  return (): void => {
    clearTimeout(first)
    clearInterval(timers.interval)
  }
}
