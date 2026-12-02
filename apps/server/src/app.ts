import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { API_ROUTES, type HealthResponse } from '@solar/shared'

export function createApp(options: { appOrigin?: string }) {
  const app = new Hono()

  // Only the web app's origin may call the API from a browser.
  // The ESP32 is not a browser, so CORS never applies to it.
  if (options.appOrigin) {
    app.use('/api/*', cors({ origin: options.appOrigin }))
  }

  // Never touches the database, so Render's health checks never wake Neon.
  app.get(API_ROUTES.health, (c) =>
    c.json<HealthResponse>({
      status: 'ok',
      service: 'solar-server',
      time: new Date().toISOString(),
    }),
  )

  return app
}
