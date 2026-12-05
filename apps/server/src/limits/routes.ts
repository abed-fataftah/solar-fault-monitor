// `GET` and `PUT /api/limits` (spec 0014, AC-3 and AC-4). Reading is public
// and served from memory; saving needs the admin key, runs in the same order
// as the readings route (body limit, key, schema), and replaces the in memory
// settings only after the database update has succeeded.
import { LimitsPutSchema, type LimitsView } from '@solar/shared'
import { Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppDeps } from '../app.ts'
import { apiError, readBody } from '../http.ts'
import { deviceKeyMatches } from '../readings/device-key.ts'
import { toLimitsView } from './settings-state.ts'

export const LIMITS_BODY_LIMIT = 1024

/** SHA-256 of both sides compared in constant time, before the body is read. Never logged. */
export const requireAdminKey =
  (adminKey: string): MiddlewareHandler =>
  async (c, next) => {
    if (!deviceKeyMatches(c.req.header('X-Admin-Key'), adminKey)) {
      return c.json(apiError('unauthorized'), 401)
    }
    await next()
  }

export const limitRoutes = (deps: AppDeps) =>
  new Hono()
    .get('/', (c) => c.json<LimitsView>(toLimitsView(deps.settings.get())))
    .put(
      '/',
      bodyLimit({
        maxSize: LIMITS_BODY_LIMIT,
        onError: (c) => c.json(apiError('too_large'), 413),
      }),
      requireAdminKey(deps.adminKey),
      async (c) => {
        const body = await readBody(c, LimitsPutSchema)
        if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)

        // A failed update throws to the central onError (5xx) and memory stays as it was.
        const saved = await deps.store.saveSettings(body.value)
        deps.settings.replace(saved)
        const view = toLimitsView(saved)
        deps.live.publish({ event: 'limits', data: view })
        deps.log.info('limits', {
          ot: view.set?.ot,
          lo: view.set?.lo,
          sh: view.set?.sh,
          offlineAfterS: view.offlineAfterS,
        })
        return c.json<LimitsView>(view)
      },
    )
