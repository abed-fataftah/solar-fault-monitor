// Small HTTP helpers shared by the routes: read a JSON body into a Zod schema
// as a typed result, and shape the `{ ok: false, error }` bodies.
import { err, ok, type ApiError, type Result } from '@solar/shared'
import type { Context } from 'hono'
import type { z } from 'zod'

export type Issues = NonNullable<ApiError['issues']>

export const toIssues = (issues: readonly z.core.$ZodIssue[]): Issues =>
  issues.map((issue) => ({
    path: issue.path.map((part) => (typeof part === 'number' ? part : String(part))),
    message: issue.message,
  }))

/** Parses the body as JSON, then with `schema`. Malformed JSON is an issue too. */
export const readBody = async <T>(c: Context, schema: z.ZodType<T>): Promise<Result<T, Issues>> => {
  const text = await c.req.text()
  const json: Result<unknown, Issues> = (() => {
    try {
      return ok(JSON.parse(text) as unknown)
    } catch {
      return err([{ path: [], message: 'body is not valid JSON' }])
    }
  })()
  if (!json.ok) return json
  const parsed = schema.safeParse(json.value)
  return parsed.success ? ok(parsed.data) : err(toIssues(parsed.error.issues))
}

export const apiError = (error: ApiError['error'], issues?: Issues): ApiError =>
  issues === undefined ? { ok: false, error } : { ok: false, error, issues }

/** Like `readBody`, but an empty body reads as `{}` (for `POST …/end` with no options). */
export const readOptionalBody = async <T>(
  c: Context,
  schema: z.ZodType<T>,
): Promise<Result<T, Issues>> => {
  const text = await c.req.text()
  const json: Result<unknown, Issues> = (() => {
    if (text.trim() === '') return ok({})
    try {
      return ok(JSON.parse(text) as unknown)
    } catch {
      return err([{ path: [], message: 'body is not valid JSON' }])
    }
  })()
  if (!json.ok) return json
  const parsed = schema.safeParse(json.value)
  return parsed.success ? ok(parsed.data) : err(toIssues(parsed.error.issues))
}

/** A 409 body: `{ ok: false, error: 'conflict', reason, faultIds? }` (spec 0012). */
export const conflictError = (reason: string, faultIds?: readonly number[]): ApiError =>
  faultIds === undefined
    ? { ok: false, error: 'conflict', reason }
    : { ok: false, error: 'conflict', reason, faultIds }
