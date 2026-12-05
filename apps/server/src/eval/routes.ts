// `/api/eval/*` (spec 0012, AC-1 to AC-8, AC-13): owner only routes the
// runner and the report script call. Every mark is the server clock when the
// request arrives; every answer that shows a run scores it with `score.ts`.
import {
  EvalExcludeBodySchema,
  EvalInvalidateSchema,
  EvalReportQuerySchema,
  EvalRunEndSchema,
  EvalRunStartSchema,
  EvalSessionStartSchema,
  FaultIdParamSchema,
  type EvalReportDto,
  type EvalRunDto,
  type EvalSessionDto,
  type EvalStateDto,
  type ScoredRunDto,
} from '@solar/shared'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import type { AppDeps } from '../app.ts'
import { apiError, conflictError, readBody, readOptionalBody, toIssues } from '../http.ts'
import { deviceKeyMatches } from '../readings/device-key.ts'
import { buildReport } from './report.ts'
import { scoreRun } from './score.ts'
import type { RunChange, SessionData } from './store.ts'

/** Unset key: the routes do not exist (404). Wrong key: 401. Compared in constant time. */
export const requireEvalKey =
  (evalKey: string | undefined): MiddlewareHandler =>
  async (c, next) => {
    if (evalKey === undefined) return c.json(apiError('not_found'), 404)
    if (!deviceKeyMatches(c.req.header('X-Eval-Key'), evalKey)) {
      return c.json(apiError('unauthorized'), 401)
    }
    await next()
  }

const score = (data: SessionData, run: EvalRunDto, now: Date): ScoredRunDto =>
  scoreRun({
    run,
    sessionRuns: data.runs,
    faults: data.faults,
    sends: data.sends,
    receipts: data.receipts,
    now,
  })

const idParam = (c: Context): number | null => {
  const parsed = FaultIdParamSchema.safeParse({ id: c.req.param('id') })
  return parsed.success ? parsed.data.id : null
}

const invalidId = (c: Context) =>
  c.json(
    apiError('invalid_body', [{ path: ['id'], message: 'id must be a positive integer' }]),
    422,
  )

const runChangeError = (c: Context, error: RunChange) => {
  switch (error) {
    case 'not_found':
      return c.json(apiError('not_found'), 404)
    case 'run_not_open':
    case 'run_open':
      return c.json(conflictError(error), 409)
    case 'invalid':
      return c.json(
        apiError('invalid_body', [
          { path: [], message: 'only an open trial that is not yet restored can be restored' },
        ]),
        422,
      )
    default: {
      const unhandled: never = error
      throw new Error(`unhandled run change ${String(unhandled)}`)
    }
  }
}

export const evalRoutes = (deps: AppDeps) => {
  const { evalStore: store, now } = deps

  /** The run, scored against a fresh read of its session. */
  const scoredRun = async (runId: number): Promise<ScoredRunDto | null> => {
    const sessionId = await store.runSessionId(runId)
    if (sessionId === null) return null
    const data = await store.sessionData(sessionId)
    const run = data?.runs.find((r) => r.id === runId)
    return data === null || data === undefined || run === undefined ? null : score(data, run, now())
  }

  /** Answers the changed run, scored. */
  const runAnswer = async (c: Context, runId: number) => {
    const scored = await scoredRun(runId)
    return scored === null ? c.json(apiError('not_found'), 404) : c.json<ScoredRunDto>(scored)
  }

  return new Hono()
    .use('*', requireEvalKey(deps.evalKey))

    .get('/state', async (c) => {
      const data = await store.openSessionData()
      if (data === null) {
        return c.json<EvalStateDto>({ session: null, openRun: null, lastRun: null })
      }
      const at = now()
      const open = data.runs.find((r) => r.endedAt === null)
      const last = data.runs.filter((r) => r.endedAt !== null).at(-1)
      return c.json<EvalStateDto>({
        session: data.session,
        openRun: open === undefined ? null : score(data, open, at),
        lastRun: last === undefined ? null : score(data, last, at),
      })
    })

    .post('/sessions', async (c) => {
      const body = await readBody(c, EvalSessionStartSchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      const opened = await store.openSession(body.value, now())
      if (!opened.ok) return c.json(conflictError(opened.error), 409)
      return c.json<EvalSessionDto>(opened.value, 201)
    })

    .get('/sessions', async (c) => c.json<readonly EvalSessionDto[]>(await store.listSessions()))

    .post('/sessions/:id/end', async (c) => {
      const id = idParam(c)
      if (id === null) return invalidId(c)
      const ended = await store.endSession(id, now())
      if (ended.ok) return c.json<EvalSessionDto>(ended.value)
      return ended.error === 'not_found'
        ? c.json(apiError('not_found'), 404)
        : c.json(conflictError(ended.error), 409)
    })

    .post('/sessions/:id/exclude', async (c) => {
      const id = idParam(c)
      if (id === null) return invalidId(c)
      const body = await readBody(c, EvalExcludeBodySchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      const changed = await store.excludeSession(id, body.value.excluded, body.value.reason ?? null)
      if (changed.ok) return c.json<EvalSessionDto>(changed.value)
      return changed.error === 'not_found'
        ? c.json(apiError('not_found'), 404)
        : c.json(conflictError(changed.error), 409)
    })

    .post('/runs', async (c) => {
      const body = await readBody(c, EvalRunStartSchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      const started = await store.startRun(body.value, now())
      if (!started.ok) {
        const refusal = started.error
        return refusal.kind === 'conflict'
          ? c.json(conflictError(refusal.reason, refusal.faultIds), 409)
          : c.json(
              apiError('invalid_body', [{ path: ['expectedType'], message: refusal.message }]),
              422,
            )
      }
      const scored = await scoredRun(started.value.id)
      if (scored === null) return c.json(apiError('not_found'), 404)
      return c.json<ScoredRunDto>(scored, 201)
    })

    .get('/runs/:id', async (c) => {
      const id = idParam(c)
      if (id === null) return invalidId(c)
      return runAnswer(c, id)
    })

    .post('/runs/:id/restore', async (c) => {
      const id = idParam(c)
      if (id === null) return invalidId(c)
      const changed = await store.restoreRun(id, now())
      return changed.ok ? runAnswer(c, id) : runChangeError(c, changed.error)
    })

    .post('/runs/:id/end', async (c) => {
      const id = idParam(c)
      if (id === null) return invalidId(c)
      const body = await readOptionalBody(c, EvalRunEndSchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      const changed = await store.endRun(id, body.value.aborted ?? false, now())
      return changed.ok ? runAnswer(c, id) : runChangeError(c, changed.error)
    })

    .post('/runs/:id/invalidate', async (c) => {
      const id = idParam(c)
      if (id === null) return invalidId(c)
      const body = await readBody(c, EvalInvalidateSchema)
      if (!body.ok) return c.json(apiError('invalid_body', body.error), 422)
      const changed = await store.invalidateRun(id, body.value)
      return changed.ok ? runAnswer(c, id) : runChangeError(c, changed.error)
    })

    .get('/report', async (c) => {
      const query = EvalReportQuerySchema.safeParse({ session: c.req.queries('session') })
      if (!query.success) {
        return c.json(apiError('invalid_body', toIssues(query.error.issues)), 422)
      }
      const sessions = await store.listSessions()
      const asked = query.data.session
      // Default: every closed session that is not excluded (AC-13).
      const included = sessions.filter((s) =>
        asked === undefined ? s.endedAt !== null && !s.excluded : asked.includes(s.id),
      )
      const data = await Promise.all(included.map((s) => store.sessionData(s.id)))
      return c.json<EvalReportDto>(
        buildReport({
          included: data.flatMap((d) => (d === null ? [] : [d])),
          allSessions: sessions,
          now: now(),
        }),
      )
    })
}
