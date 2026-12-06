import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { createDb } from './db/client.ts'
import { createDbEvalStore } from './eval/store.ts'
import { parseEnv } from './env.ts'
import { log } from './log.ts'
import { createLiveHub } from './live/hub.ts'
import { createSettingsState } from './limits/settings-state.ts'
import { startOfflineTimer } from './offline/timer.ts'
import { bootPush } from './push/boot-push.ts'
import { createPushDispatcher } from './push/dispatch.ts'
import { createWebPushSender } from './push/web-push.ts'
import { startPruneTimer } from './readings/prune.ts'
import { createDbStore } from './readings/store.ts'

const env = parseEnv(process.env)
if (!env.ok) {
  log.error('invalid environment, see apps/server/.env.example', { issues: env.error })
  process.exit(1)
}

const {
  PORT: port,
  APP_ORIGIN,
  DATABASE_URL,
  DEVICE_KEY,
  ADMIN_KEY,
  EVAL_KEY,
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  VAPID_SUBJECT,
} = env.value
const now = (): Date => new Date()
const bootAt = now()
const { db, pool } = createDb(DATABASE_URL, log)
const store = createDbStore(db)
const push = createPushDispatcher({
  store,
  send: createWebPushSender(
    { subject: VAPID_SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY },
    log,
  ),
  now,
  log,
})
const live = createLiveHub()
// Boot reads the settings once; saves replace them (spec 0014).
const settings = createSettingsState(await store.loadSettings())
const app = createApp({
  appOrigin: APP_ORIGIN,
  deviceKey: DEVICE_KEY,
  adminKey: ADMIN_KEY,
  settings,
  ...(EVAL_KEY === undefined ? {} : { evalKey: EVAL_KEY }),
  evalStore: createDbEvalStore(db),
  bootedAt: bootAt,
  store,
  push,
  live,
  now,
  log,
})
const stopPrune = startPruneTimer(db, log)
const { board: bootBoard } = await store.snapshot()
const stopOffline = startOfflineTimer(
  { store, push, live, now, log, offlineAfterS: () => settings.get().offlineAfterS, bootAt },
  bootBoard,
)

const server = serve({ fetch: app.fetch, port }, (info) => {
  log.info('server started', { port: info.port })
  void bootPush({ store, push, now, log })
})

// Render sends SIGTERM before replacing the instance on a deploy.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    stopPrune()
    stopOffline()
    server.close(() => {
      void pool.end().finally(() => process.exit(0))
    })
  })
}
