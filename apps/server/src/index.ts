import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { createDb } from './db/client.ts'
import { parseEnv } from './env.ts'
import { log } from './log.ts'
import { startPruneTimer } from './readings/prune.ts'

const env = parseEnv(process.env)
if (!env.ok) {
  log.error('invalid environment, see apps/server/.env.example', { issues: env.error })
  process.exit(1)
}

const { PORT: port, APP_ORIGIN, DATABASE_URL } = env.value
const { db, pool } = createDb(DATABASE_URL, log)
const app = createApp({ appOrigin: APP_ORIGIN })
const stopPrune = startPruneTimer(db, log)

const server = serve({ fetch: app.fetch, port }, (info) => {
  log.info('server started', { port: info.port })
})

// Render sends SIGTERM before replacing the instance on a deploy.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    stopPrune()
    server.close(() => {
      void pool.end().finally(() => process.exit(0))
    })
  })
}
