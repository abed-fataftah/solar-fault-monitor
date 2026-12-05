import { API_ROUTES, type HealthResponse } from '@solar/shared'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { chartRoutes } from './charts/routes.ts'
import { evalRoutes } from './eval/routes.ts'
import type { EvalStore } from './eval/store.ts'
import { faultRoutes } from './faults/routes.ts'
import { apiError } from './http.ts'
import { limitRoutes } from './limits/routes.ts'
import type { SettingsState } from './limits/settings-state.ts'
import type { LiveHub } from './live/hub.ts'
import { liveRoutes } from './live/routes.ts'
import type { Log } from './log.ts'
import type { PushDispatcher } from './push/dispatch.ts'
import { pushRoutes } from './push/routes.ts'
import { readingRoutes } from './readings/routes.ts'
import type { Store } from './readings/store.ts'

/** Everything the routes touch, injected so tests run without env, network or DB. */
export type AppDeps = {
  /** The web app's URL, the only origin CORS allows. Unset locally. */
  readonly appOrigin?: string
  readonly deviceKey: string
  /** Allows `PUT /api/limits` (spec 0014, AC-4). */
  readonly adminKey: string
  /** The in memory settings: limits set from the app and the offline time (spec 0014). */
  readonly settings: SettingsState
  /** Enables `/api/eval` (spec 0012, AC-1); unset, those routes answer 404. */
  readonly evalKey?: string
  readonly evalStore: EvalStore
  /** When this process started, for the runner's restart watch (spec 0012, AC-12). */
  readonly bootedAt: Date
  readonly store: Store
  readonly push: PushDispatcher
  /** The SSE fan out: the one in memory client set (spec 0001). */
  readonly live: LiveHub
  /** The one server clock (spec 0002): every stored time comes from here. */
  readonly now: () => Date
  readonly log: Log
}

export function createApp(deps: AppDeps) {
  const app = new Hono()

  // Only the web app's origin may call the API from a browser.
  // The ESP32 is not a browser, so CORS never applies to it.
  if (deps.appOrigin) {
    app.use('/api/*', cors({ origin: deps.appOrigin }))
  }

  // Never touches the database, so Render's health checks never wake Neon.
  app.get(API_ROUTES.health, (c) =>
    c.json<HealthResponse>({
      status: 'ok',
      service: 'solar-server',
      time: new Date().toISOString(),
      bootedAt: deps.bootedAt.toISOString(),
    }),
  )

  app.route('/', liveRoutes(deps))
  app.route(API_ROUTES.series, chartRoutes(deps))
  app.route(API_ROUTES.readings, readingRoutes(deps))
  app.route('/api/push', pushRoutes(deps))
  app.route(API_ROUTES.faults, faultRoutes(deps))
  app.route('/api/eval', evalRoutes(deps))
  app.route(API_ROUTES.limits, limitRoutes(deps))

  // A bad reading never crashes the process: anything unexpected lands here.
  app.onError((error, c) => {
    deps.log.error('request failed', {
      method: c.req.method,
      path: c.req.path,
      error: error.message,
    })
    return c.json(apiError('internal'), 500)
  })

  return app
}
