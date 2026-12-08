// `POST /api/push/subscribe` and `/unsubscribe` (spec 0005, AC-9). Public, like
// the rest of the read API; the endpoint host check and the 50 row cap bound abuse.
import {
  PushReceiptBodySchema,
  PushSubscribeBodySchema,
  PushUnsubscribeBodySchema,
  type OkResponse,
} from '@solar/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppDeps } from '../app.ts'
import { apiError, readBody } from '../http.ts'
import { platformFromUserAgent } from './platform.ts'

/** Every push body is a few hundred bytes; the routes are public, so cap what they buffer. */
export const PUSH_BODY_LIMIT = 4 * 1024

export const pushRoutes = (deps: AppDeps) =>
  new Hono()
    .use(
      bodyLimit({
        maxSize: PUSH_BODY_LIMIT,
        onError: (c) => c.json(apiError('too_large'), 413),
      }),
    )
    .post('/subscribe', async (c) => {
      const body = await readBody(c, PushSubscribeBodySchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      const platform = platformFromUserAgent(c.req.header('User-Agent'))
      await deps.store.upsertSubscription(body.value, deps.now(), platform)
      return c.json<OkResponse>({ ok: true })
    })
    .post('/unsubscribe', async (c) => {
      const body = await readBody(c, PushUnsubscribeBodySchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      await deps.store.deleteSubscription(body.value.endpoint)
      return c.json<OkResponse>({ ok: true })
    })
    // The service worker's receipt (spec 0012, AC-10). Public, because a worker
    // cannot hold a secret; it writes only inside an open session, for a real
    // fault and a saved endpoint, once, and always answers 204.
    .post('/receipts', async (c) => {
      const body = await readBody(c, PushReceiptBodySchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      await deps.evalStore.recordReceipt(body.value, deps.now())
      return c.body(null, 204)
    })
