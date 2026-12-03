// `GET /api/faults/:id` (spec 0005, AC-10): one fault with its opening and
// clearing readings, for the alert card a push opens.
import { FaultIdParamSchema, type FaultDetail } from '@solar/shared'
import { Hono } from 'hono'
import type { AppDeps } from '../app.ts'
import { apiError } from '../http.ts'

export const faultRoutes = (deps: AppDeps) =>
  new Hono().get('/:id', async (c) => {
    const param = FaultIdParamSchema.safeParse({ id: c.req.param('id') })
    if (!param.success) {
      return c.json(
        apiError(
          'invalid_body',
          param.error.issues.map((issue) => ({ path: ['id'], message: issue.message })),
        ),
        422,
      )
    }
    const detail = await deps.store.faultDetail(param.data.id)
    if (detail === null) return c.json(apiError('not_found'), 404)
    return c.json<FaultDetail>(detail)
  })
