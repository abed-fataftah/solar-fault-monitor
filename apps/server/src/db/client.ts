// The database edge: one pg pool on Neon's pooled URL (spec 0001, runtime rules).
import { Socket } from 'node:net'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import type { Log } from '../log.ts'
import * as schema from './schema.ts'

export type Db = NodePgDatabase<typeof schema>

/**
 * How long a checked out connection may hear nothing from Neon before it is
 * dropped. A link that dies without a reset (half open) otherwise leaves the
 * query waiting for the OS, minutes, holding one of the 5 pool slots.
 */
export const QUERY_SILENCE_MS = 15_000

/** The pg client's socket. `connection.stream` is not in pg's types, so narrow it. */
const socketOf = (client: unknown): Socket | null => {
  const connection =
    typeof client === 'object' && client !== null && 'connection' in client
      ? client.connection
      : null
  const stream =
    typeof connection === 'object' && connection !== null && 'stream' in connection
      ? connection.stream
      : null
  return stream instanceof Socket ? stream : null
}

export const createDb = (
  url: string,
  log: Log,
  querySilenceMs = QUERY_SILENCE_MS,
): { readonly db: Db; readonly pool: Pool } => {
  const pool = new Pool({
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })
  // Neon suspends idle compute and drops connections: log it, never crash.
  pool.on('error', (error) => log.error('db pool error', { error: error.message }))
  // A connection dropped while checked out (between two statements of a
  // transaction) errors on its client, not the pool; unhandled, that ends the
  // process. The query in flight still fails and the caller handles that.
  pool.on('connect', (client) => {
    client.on('error', (error) => log.error('db client error', { error: error.message }))
    // Destroying the socket fails the query in flight and the client, so the
    // pool drops it on release instead of handing out a stuck connection.
    const socket = socketOf(client)
    socket?.on('timeout', () =>
      socket.destroy(new Error(`no reply from the database for ${querySilenceMs / 1000} s`)),
    )
  })
  // The silence timer runs only while a client is checked out: an idle pooled
  // connection is quiet on purpose and the pool's idle timeout closes it.
  pool.on('acquire', (client) => socketOf(client)?.setTimeout(querySilenceMs))
  pool.on('release', (_error, client) => socketOf(client)?.setTimeout(0))

  // Drizzle's pool transaction sends `begin` before its try/finally, so a
  // `begin` that fails (the first query on a dead socket) never releases the
  // client and the slot is lost for good. Check the client out here and always
  // release it: the pool drops a released client that is no longer usable.
  const transaction: Db['transaction'] = async (run, config) => {
    const client = await pool.connect()
    try {
      return await drizzle(client, { schema }).transaction(run, config)
    } finally {
      client.release()
    }
  }
  const base = drizzle(pool, { schema })
  const db: Db = new Proxy(base, {
    get: (target, key, receiver) =>
      key === 'transaction' ? transaction : Reflect.get(target, key, receiver),
  })
  return { db, pool }
}
