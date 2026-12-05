// Runs `createDbStore` against the real Neon dev branch (spec 0005, AC-6, AC-8).
// Skipped unless DATABASE_URL_DIRECT is set (apps/server/.env). Concurrency
// needs real commits, so this suite writes rows under its own session id,
// then deletes them and puts `board_state` back. It skips itself when a board
// fault is already open, so it never touches a fault you are watching.
import { existsSync } from 'node:fs'
import type { ReadingPost } from '@solar/shared'
import { and, eq, inArray, isNull, or } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '../db/client.ts'
import * as schema from '../db/schema.ts'
import { createDbStore, type Store } from './store.ts'

if (existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.DATABASE_URL_DIRECT

const SESSION = `db${Date.now().toString(16).slice(-6)}`

const hot = (seq: number, tempC: number): ReadingPost => ({
  v: 1,
  sessionId: SESSION,
  seq,
  flags: 0,
  faultMask: 1,
  faultAgesMs: [2000],
  voltageV: 12.4,
  currentA: 0.8,
  tempC,
  lightPct: 78,
  dustPct: 12,
  raw: { voltage: 512, current: 300, temp: 180, light: 800, dust: 120 },
})

describe.skipIf(!url)('createDbStore on Neon', () => {
  const pool = new Pool({ connectionString: url, max: 4 })
  const db: Db = drizzle(pool, { schema })
  const store: Store = createDbStore(db)
  const state: { board?: schema.BoardStateRow; anyOpen: boolean; faultIds: number[] } = {
    anyOpen: true,
    faultIds: [],
  }

  beforeAll(async () => {
    const [board] = await db.select().from(schema.boardState).where(eq(schema.boardState.id, 1))
    state.board = board
    const open = await db
      .select({ id: schema.faults.id })
      .from(schema.faults)
      .where(isNull(schema.faults.clearedAt))
    state.anyOpen = open.length > 0
    if (state.anyOpen) console.warn('store.db.test: a fault is open on the dev branch, skipping')
  })

  afterAll(async () => {
    const ours = await db
      .select({ id: schema.readings.id })
      .from(schema.readings)
      .where(eq(schema.readings.sessionId, SESSION))
    const readingIds = ours.map((row) => row.id)
    if (readingIds.length > 0) {
      await db
        .delete(schema.faults)
        .where(
          or(
            inArray(schema.faults.openReadingId, readingIds),
            inArray(schema.faults.clearReadingId, readingIds),
          ),
        )
    }
    if (state.faultIds.length > 0) {
      await db.delete(schema.faults).where(inArray(schema.faults.id, state.faultIds))
    }
    await db.delete(schema.readings).where(eq(schema.readings.sessionId, SESSION))
    if (state.board !== undefined) {
      const { id: _id, ...board } = state.board
      await db.update(schema.boardState).set(board).where(eq(schema.boardState.id, 1))
    }
    await pool.end()
  })

  it('AC-6: two concurrent posts that both open overheat end with one open row', async () => {
    if (state.anyOpen) return
    const receivedAt = new Date()
    const results = await Promise.all([
      store.ingestReading({ post: hot(1, 51), receivedAt }),
      store.ingestReading({ post: hot(2, 53), receivedAt }),
    ])

    const open = await db
      .select()
      .from(schema.faults)
      .where(and(eq(schema.faults.type, 'overheat'), isNull(schema.faults.clearedAt)))
    expect(open).toHaveLength(1)
    expect(open[0]?.worstValue).toBe(53)
    expect(results.flatMap((r) => r.events).filter((e) => e.kind === 'started')).toHaveLength(1)

    const again = await store.ingestReading({ post: hot(2, 53), receivedAt })
    expect(again).toMatchObject({ duplicate: true, events: [], reading: null })
  })

  it('AC-7: markPushSent writes push_sent_at only once', async () => {
    if (state.anyOpen) return
    const [row] = await db
      .select({ id: schema.faults.id })
      .from(schema.faults)
      .where(and(eq(schema.faults.type, 'overheat'), isNull(schema.faults.clearedAt)))
    if (row === undefined) throw new Error('the AC-6 case should have opened a fault')
    const first = new Date('2026-12-03T10:00:05.000Z')
    await store.markPushSent(row.id, first)
    await store.markPushSent(row.id, new Date('2026-12-03T10:00:09.000Z'))
    const [after] = await db
      .select({ pushSentAt: schema.faults.pushSentAt })
      .from(schema.faults)
      .where(eq(schema.faults.id, row.id))
    expect(after?.pushSentAt).toEqual(first)
  })

  it('AC-8: the boot query finds a recent open fault with no push, not a cleared one', async () => {
    if (state.anyOpen) return
    const now = new Date('2026-12-03T12:00:00.000Z')
    const twoMinAgo = new Date(now.getTime() - 2 * 60_000)
    const base = {
      demo: false,
      triggerValue: 20,
      limitValue: 30,
      worstValue: 20,
      detectedAt: twoMinAgo,
      openedAt: twoMinAgo,
    }
    const inserted = await db
      .insert(schema.faults)
      .values([
        { ...base, type: 'shading' },
        { ...base, type: 'panel_cut', clearedAt: now },
      ])
      .returning({ id: schema.faults.id, type: schema.faults.type })
    state.faultIds.push(...inserted.map((r) => r.id))

    const waiting = await store.faultsAwaitingPush(new Date(now.getTime() - 5 * 60_000))
    const types = waiting.filter((f) => state.faultIds.includes(f.id)).map((f) => f.type)
    expect(types).toEqual(['shading'])
  })

  it('spec 0006: a silent board opens offline once, the snapshot agrees, the next reading clears it', async () => {
    if (state.anyOpen) return
    const now = new Date()
    await db
      .update(schema.boardState)
      .set({ lastSeenAt: new Date(now.getTime() - 40_000), lastDemo: false })
      .where(eq(schema.boardState.id, 1))

    const tick = { now, bootAt: new Date(now.getTime() - 60_000), offlineAfterS: 30 }
    const opened = await store.tickOffline(tick)
    if (opened === null) throw new Error('a 40 s silence past a 30 s limit should open offline')
    state.faultIds.push(opened.fault.id)
    expect(opened.fault).toMatchObject({ type: 'offline', triggerValue: 40, limitValue: 30 })
    expect(opened.board.online).toBe(false)
    expect(await store.tickOffline(tick)).toBeNull()

    const snapshot = await store.snapshot()
    expect(snapshot.board.online).toBe(false)
    expect(snapshot.openFaults.map((f) => f.type)).toContain('offline')

    const back = await store.ingestReading({
      post: { ...hot(10, 30), faultMask: 0, faultAgesMs: [] },
      receivedAt: new Date(now.getTime() + 1000),
    })
    expect(back.board.online).toBe(true)
    expect(back.reading?.tempC).toBe(30)
    expect(back.events.filter((e) => e.kind === 'cleared').map((e) => e.fault.id)).toContain(
      opened.fault.id,
    )
  })

  it('spec 0010: listFaults pages newest first by id, by an exclusive cursor, and filters demo', async () => {
    // Read only: checks whatever rows the dev branch holds.
    const first = await store.listFaults({ limit: 3 })
    const ids = first.items.map((fault) => fault.id)
    expect(ids).toEqual(ids.toSorted((a, b) => b - a))
    expect(first.nextCursor === null || first.nextCursor === ids.at(-1)).toBe(true)
    const cursor = first.nextCursor
    const next = cursor === null ? [] : (await store.listFaults({ limit: 3, cursor })).items
    expect(next.every((fault) => cursor !== null && fault.id < cursor)).toBe(true)
    const real = await store.listFaults({ limit: 100, demo: false })
    expect(real.items.every((fault) => !fault.demo)).toBe(true)
    const demo = await store.listFaults({ limit: 100, demo: true })
    expect(demo.items.every((fault) => fault.demo)).toBe(true)
  })
})
