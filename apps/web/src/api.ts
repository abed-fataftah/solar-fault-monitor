// The API edge: base URL from the validated env, JSON in and out. Responses
// are checked with the shared Zod schemas where the app reads them.
import type { z } from 'zod'
import { env } from './env'

/** Empty in local dev (Vite proxies /api); the server's public URL in production. */
export const API_URL: string = env.VITE_API_URL ?? ''

/** A non 2xx answer, kept with its status so callers can tell a 404 apart. */
export type HttpError = Error & { readonly status: number }

const httpError = (status: number, path: string): HttpError =>
  Object.assign(new Error(`${path} answered ${status}`), { name: 'HttpError', status })

export const httpStatus = (error: unknown): number | undefined =>
  error instanceof Error && 'status' in error && typeof error.status === 'number'
    ? error.status
    : undefined

export const MAX_RETRIES = 3

/** Up to 3 retries, never for a 4xx answer (History and Charts). */
export const shouldRetry = (failures: number, error: unknown): boolean => {
  const status = httpStatus(error)
  const clientError = status !== undefined && status >= 400 && status < 500
  return !clientError && failures < MAX_RETRIES
}

export const isNotFound = (error: unknown): boolean => httpStatus(error) === 404

export const getJson = async <T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> => {
  const res = await fetch(`${API_URL}${path}`, { signal })
  if (!res.ok) throw httpError(res.status, path)
  return schema.parse(await res.json())
}

export const postJson = async (path: string, body: unknown): Promise<void> => {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw httpError(res.status, path)
}
