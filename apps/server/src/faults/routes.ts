// `GET /api/faults` (spec 0010, AC-1): one page of the fault history, newest
// first. `GET /api/faults/:id` (spec 0005, AC-10): one fault with its opening
// and clearing readings, for the alert card a push opens.
import {
  FaultIdParamSchema,
  FaultsQuerySchema,
  type FaultDetail,
  type FaultPage,
} from '@solar/shared'
import { Hono } from 'hono'
import type { AppDeps } from '../app.ts'
import { apiError, toIssues } from '../http.ts'

export const faultRoutes = (deps: AppDeps) =>
  new Hono()
    .get('/', async (c) => {
      const query = FaultsQuerySchema.safeParse(c.req.query())
      if (!query.success) {
        return c.json(apiError('invalid_body', toIssues(query.error.issues)), 422)
      }
      return c.json<FaultPage>(await deps.store.listFaults(query.data))
    })
    .get('/:id', async (c) => {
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
