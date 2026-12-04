// The database edge: one pg pool on Neon's pooled URL (spec 0001, runtime rules).
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import type { Log } from '../log.ts'
import * as schema from './schema.ts'

export type Db = NodePgDatabase<typeof schema>

export const createDb = (url: string, log: Log): { readonly db: Db; readonly pool: Pool } => {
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
  })
  return { db: drizzle(pool, { schema }), pool }
}
