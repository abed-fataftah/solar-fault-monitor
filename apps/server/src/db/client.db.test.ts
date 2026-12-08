// Runs `createDb` against the real Neon dev branch. Skipped unless
// DATABASE_URL_DIRECT is set (apps/server/.env). Read only: every query is
// `select 1`. Covers a link that dies without a reset (half open): before the
// fix a query on that socket waited minutes and a failed `begin` leaked its
// pool slot for good.
import { existsSync } from 'node:fs'
import { Socket } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import type { Log } from '../log.ts'
import { createDb } from './client.ts'

if (existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.DATABASE_URL_DIRECT

const SILENCE_MS = 1_000
const quiet: Log = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }

/** Stops reading the socket of the pool's idle client: no reply ever arrives, as on a half open link. */
const silenceIdleClient = (pool: object): void => {
  const idle = Reflect.get(pool, '_idle')
  const item: unknown = Array.isArray(idle) ? idle[0] : undefined
  const client = typeof item === 'object' && item !== null ? Reflect.get(item, 'client') : null
  const connection =
    typeof client === 'object' && client !== null ? Reflect.get(client, 'connection') : null
  const stream =
    typeof connection === 'object' && connection !== null ? Reflect.get(connection, 'stream') : null
  if (!(stream instanceof Socket)) throw new Error('no idle pooled socket to silence')
  stream.pause()
}

describe.skipIf(!url)('createDb on Neon', () => {
  const { db, pool } = createDb(url ?? '', quiet, SILENCE_MS)
  afterAll(() => pool.end())

  it('runs a transaction through the pool and returns its value', async () => {
    const value = await db.transaction(async (tx) => (await tx.execute('select 1 as one')).rows[0])
    expect(value).toEqual({ one: 1 })
    expect(pool.totalCount - pool.idleCount).toBe(0)
  })

  it('fails a transaction on a silent socket within the limit and frees its slot', async () => {
    await db.execute('select 1')
    silenceIdleClient(pool)
    const start = Date.now()

    await expect(db.transaction(async (tx) => tx.execute('select 1'))).rejects.toThrow(
      'Failed query',
    )

    expect(Date.now() - start).toBeLessThan(SILENCE_MS + 5_000)
    expect(pool.totalCount - pool.idleCount).toBe(0)
    await expect(db.execute('select 1')).resolves.toBeDefined()
  }, 20_000)
})
