// Runs against the real Neon dev branch (spec 0002, AC-5, AC-6, AC-9).
// Skipped unless DATABASE_URL_DIRECT is set (apps/server/.env). Every case runs
// inside one transaction that is rolled back, so the dev data is left untouched.
import { existsSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runPrune } from '../readings/prune.ts'
import type { Db } from './client.ts'
import * as schema from './schema.ts'

if (existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.DATABASE_URL_DIRECT

const NOW = new Date('2026-12-02T10:00:00.000Z')
const OLD = new Date('2026-10-01T10:00:00.000Z')

const reading = (seq: number, receivedAt: Date = NOW): schema.NewReadingRow => ({
  receivedAt,
  sessionId: 'testdb01',
  seq,
  voltageV: 12.4,
  currentA: 0.8,
  tempC: 31.5,
  lightPct: 78,
  dustPct: 12,
  rawVoltage: 512,
  rawCurrent: 300,
  rawTemp: 180,
  rawLight: 800,
  rawDust: 120,
  faultMask: 0,
  dark: false,
  demo: false,
})

const openFault = (openReadingId: number | null): schema.NewFaultRow => ({
  type: 'overheat',
  demo: false,
  triggerValue: 64.2,
  limitValue: 60,
  worstValue: 64.2,
  detectedAt: NOW,
  openedAt: NOW,
  openReadingId,
})

describe.skipIf(!url)('database constraints on Neon', () => {
  const client = new Client({ connectionString: url })
  const db: Db = drizzle(client, { schema })

  /** Runs `body` in a savepoint and returns the Postgres error code it raised, if any. */
  const errorCode = async (body: () => Promise<unknown>): Promise<string | undefined> => {
    await client.query('savepoint attempt')
    try {
      await body()
      await client.query('release savepoint attempt')
      return undefined
    } catch (error) {
      await client.query('rollback to savepoint attempt')
      const cause = (error as { cause?: { code?: string } }).cause
      return cause?.code ?? (error as { code?: string }).code
    }
  }

  const insertReading = async (seq: number, receivedAt?: Date): Promise<number> => {
    const [row] = await db
      .insert(schema.readings)
      .values(reading(seq, receivedAt))
      .returning({ id: schema.readings.id })
    if (!row) throw new Error('insert returned no row')
    return row.id
  }

  beforeAll(async () => {
    await client.connect()
    await client.query('begin')
  })

  afterAll(async () => {
    await client.query('rollback')
    await client.end()
  })

  it('AC-5: seeds exactly one board_state row and one settings row', async () => {
    expect(await db.select().from(schema.settings)).toEqual([
      {
        id: 1,
        offlineAfterS: 30,
        retentionDays: 30,
        overheatC: null,
        lowOutputW: null,
        shadingPct: null,
        updatedAt: null,
      },
    ])
    expect(await db.select({ id: schema.boardState.id }).from(schema.boardState)).toEqual([
      { id: 1 },
    ])
    expect(await errorCode(() => db.insert(schema.settings).values({ id: 2 }))).toBe('23514')
  })

  it('AC-5: rejects out of range values with check constraints', async () => {
    const bad = { ...reading(900), rawTemp: 1024 }
    expect(await errorCode(() => db.insert(schema.readings).values(bad))).toBe('23514')
    const badMask = { ...reading(901), faultMask: 16 }
    expect(await errorCode(() => db.insert(schema.readings).values(badMask))).toBe('23514')
  })

  it('spec 0014 AC-1: board limits stay in range and are null together or set together', async () => {
    const set = (values: Partial<typeof schema.settings.$inferInsert>) =>
      errorCode(() => db.update(schema.settings).set(values))
    expect(await set({ overheatC: 35 })).toBe('23514')
    expect(await set({ overheatC: 95, lowOutputW: 2.5, shadingPct: 30 })).toBe('23514')
    expect(await set({ overheatC: 35, lowOutputW: 0.4, shadingPct: 30 })).toBe('23514')
    expect(await set({ overheatC: 35, lowOutputW: 2.5, shadingPct: 56 })).toBe('23514')
    expect(await set({ overheatC: 35, lowOutputW: 2.55, shadingPct: 30 })).toBeUndefined()
    const [row] = await db.select().from(schema.settings)
    expect(row?.lowOutputW).toBeCloseTo(2.55, 5)
  })

  it('AC-6: stores the same (session_id, seq) once', async () => {
    await insertReading(1)
    const again = await db
      .insert(schema.readings)
      .values(reading(1))
      .onConflictDoNothing({ target: [schema.readings.sessionId, schema.readings.seq] })
      .returning({ id: schema.readings.id })
    expect(again).toEqual([])
    expect(await errorCode(() => insertReading(1))).toBe('23505')
  })

  it('AC-6: refuses a second open fault of the same type', async () => {
    const readingId = await insertReading(2)
    await db.insert(schema.faults).values(openFault(readingId))
    expect(await errorCode(() => db.insert(schema.faults).values(openFault(null)))).toBe('23505')
  })

  it('AC-6: refuses to delete a reading a fault links to', async () => {
    const readingId = await insertReading(3)
    await db.insert(schema.faults).values({ ...openFault(readingId), type: 'shading' })
    expect(
      await errorCode(() => db.delete(schema.readings).where(eq(schema.readings.id, readingId))),
    ).toBe('23001') // restrict_violation, from ON DELETE RESTRICT
  })

  it('AC-9: prune deletes old unlinked readings and keeps linked ones', async () => {
    const oldLinked = await insertReading(10, OLD)
    const oldLoose = await insertReading(11, OLD)
    const fresh = await insertReading(12, NOW)
    await db.insert(schema.faults).values({
      ...openFault(oldLinked),
      type: 'panel_cut',
      openedAt: OLD,
      detectedAt: OLD,
      clearedAt: OLD,
    })

    expect(await runPrune(db, NOW)).toBeGreaterThanOrEqual(1)

    const left = await db.select({ id: schema.readings.id }).from(schema.readings)
    const ids = left.map((row) => row.id)
    expect(ids).toContain(oldLinked)
    expect(ids).toContain(fresh)
    expect(ids).not.toContain(oldLoose)
  })
})
