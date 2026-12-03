// `POST /api/push/subscribe` and `/unsubscribe` (spec 0005, AC-9). Public, like
// the rest of the read API; the endpoint host check and the 50 row cap bound abuse.
import { PushSubscribeBodySchema, PushUnsubscribeBodySchema, type OkResponse } from '@solar/shared'
import { Hono } from 'hono'
import type { AppDeps } from '../app.ts'
import { apiError, readBody } from '../http.ts'

export const pushRoutes = (deps: AppDeps) =>
  new Hono()
    .post('/subscribe', async (c) => {
      const body = await readBody(c, PushSubscribeBodySchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      await deps.store.upsertSubscription(body.value, deps.now())
      return c.json<OkResponse>({ ok: true })
    })
    .post('/unsubscribe', async (c) => {
      const body = await readBody(c, PushUnsubscribeBodySchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      await deps.store.deleteSubscription(body.value.endpoint)
      return c.json<OkResponse>({ ok: true })
    })
