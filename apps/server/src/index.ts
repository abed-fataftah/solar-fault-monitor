import { serve } from '@hono/node-server'
import { createApp } from './app.ts'

const port = Number(process.env.PORT ?? 8787)
const app = createApp({ appOrigin: process.env.APP_ORIGIN })

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(JSON.stringify({ msg: 'server started', port: info.port }))
})

// Render sends SIGTERM before replacing the instance on a deploy.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
