// The two reads behind `GET /api/readings/series` (spec 0013), built here and
// run by the store: the epoch aligned bucket query and the fault window query.
import { SERIES_FAULT_LIMIT } from '@solar/shared'
import { and, desc, gte, isNull, lte, or, sql, type SQL } from 'drizzle-orm'
import type { Db } from '../db/client.ts'
import { faults, readings } from '../db/schema.ts'
import type { SeriesWindow } from './series.ts'

const watts = sql`(${readings.voltageV} * ${readings.currentA})`

/** Floats come back as numbers; `count(*)` is cast to int so it is one too. */
const num = (expr: SQL) => sql<number>`(${expr})::float8`

/** Buckets on the Unix epoch, so the app's live fold lands a reading in the same one (AC-1, AC-9). */
export const seriesBucketsQuery = (db: Db, window: SeriesWindow) => {
  const bucket = sql<Date>`date_bin(make_interval(secs => ${window.bucketS}), ${readings.receivedAt}, timestamptz '1970-01-01 00:00:00+00')`
  return db
    .select({
      t: bucket.mapWith((value: string | Date) => new Date(value)),
      n: sql<number>`count(*)::int`,
      darkShare: num(sql`avg(${readings.dark}::int)`),
      vAvg: num(sql`avg(${readings.voltageV})`),
      vMin: num(sql`min(${readings.voltageV})`),
      vMax: num(sql`max(${readings.voltageV})`),
      wAvg: num(sql`avg(${watts})`),
      wMin: num(sql`min(${watts})`),
      wMax: num(sql`max(${watts})`),
      tempAvg: num(sql`avg(${readings.tempC})`),
      tempMin: num(sql`min(${readings.tempC})`),
      tempMax: num(sql`max(${readings.tempC})`),
      lightAvg: num(sql`avg(${readings.lightPct})`),
      lightMin: num(sql`min(${readings.lightPct})`),
      lightMax: num(sql`max(${readings.lightPct})`),
    })
    .from(readings)
    .where(and(gte(readings.receivedAt, window.from), lte(readings.receivedAt, window.to)))
    .groupBy(sql`1`)
    .orderBy(sql`1`)
}

/** Open faults first, then newest by `opened_at`, one past the limit to detect truncation (AC-2). */
export const seriesFaultsQuery = (db: Db, window: SeriesWindow) =>
  db
    .select()
    .from(faults)
    .where(
      and(
        lte(faults.openedAt, window.to),
        or(isNull(faults.clearedAt), gte(faults.clearedAt, window.from)),
      ),
    )
    .orderBy(sql`(${faults.clearedAt} is null) desc`, desc(faults.openedAt), desc(faults.id))
    .limit(SERIES_FAULT_LIMIT + 1)
