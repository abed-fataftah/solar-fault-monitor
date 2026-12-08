// `GET /api/readings/series?range=` (spec 0013, AC-1, AC-2, AC-12): bucketed
// readings and the faults in the window, for the Charts tab. Read only.
import { SeriesQuerySchema, type ReadingSeries } from '@solar/shared'
import { Hono } from 'hono'
import type { AppDeps } from '../app.ts'
import { apiError, toIssues } from '../http.ts'

export const chartRoutes = (deps: AppDeps) =>
  new Hono().get('/', async (c) => {
    const query = SeriesQuerySchema.safeParse(c.req.query())
    if (!query.success) {
      return c.json(apiError('invalid_body', toIssues(query.error.issues)), 422)
    }
    const { range } = query.data
    const started = performance.now()
    const series = await deps.store.readingSeries(range, deps.now())
    deps.log.info('series', {
      range,
      buckets: series.points.length,
      readings: series.points.reduce((sum, point) => sum + point.n, 0),
      faults: series.faults.length,
      ms: Math.round(performance.now() - started),
    })
    return c.json<ReadingSeries>(series)
  })
