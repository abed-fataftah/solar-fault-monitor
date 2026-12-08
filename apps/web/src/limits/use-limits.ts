// The limits data edge (spec 0014, AC-13): the `['limits']` query over
// `GET /api/limits`, and the save over `PUT /api/limits` with the admin key.
// The SSE `limits` event and a stream reconnect write into the same entry
// (`handleLiveEvent` and `useLive` in live/use-live.ts).
import { API_ROUTES, LimitsViewSchema, type LimitsPut, type LimitsView } from '@solar/shared'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { API_URL, getJson, shouldRetry } from '@/api'
import { WAKE_TIMEOUT_MS } from '@/alerts/fault-poll'
import { fieldsFromIssues, type LimitField } from './limits-model'

export const LIMITS_QUERY_KEY = ['limits'] as const

/** Only the part of a 422 body the screen reads: which fields were refused. */
const IssuesBodySchema = z.object({
  issues: z.array(z.object({ path: z.array(z.union([z.string(), z.number()])) })).default([]),
})

export const useLimits = () =>
  useQuery({
    queryKey: LIMITS_QUERY_KEY,
    queryFn: ({ signal }) =>
      getJson(
        API_ROUTES.limits,
        LimitsViewSchema,
        // The free server may be asleep, so give it time to wake up.
        AbortSignal.any([signal, AbortSignal.timeout(WAKE_TIMEOUT_MS)]),
      ),
    // The stream's `limits` event keeps it fresh; a reconnect refetches it.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: shouldRetry,
  })

/** A save's answer. A network failure or a 5xx is `failed`; the screen keeps your edits. */
export type SaveResult =
  | { readonly ok: true; readonly view: LimitsView }
  | { readonly ok: false; readonly error: 'unauthorized' }
  | { readonly ok: false; readonly error: 'invalid'; readonly fields: readonly LimitField[] }
  | { readonly ok: false; readonly error: 'failed' }

const FAILED: SaveResult = { ok: false, error: 'failed' }

/** `PUT /api/limits`. Never throws: every answer becomes a `SaveResult`. */
export const saveLimits = async (body: LimitsPut, adminKey: string): Promise<SaveResult> => {
  try {
    const res = await fetch(`${API_URL}${API_ROUTES.limits}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': adminKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(WAKE_TIMEOUT_MS),
    })
    if (res.status === 401) return { ok: false, error: 'unauthorized' }
    if (res.status === 422) {
      const parsed = IssuesBodySchema.safeParse(await res.json())
      const fields = parsed.success ? fieldsFromIssues(parsed.data.issues) : []
      return { ok: false, error: 'invalid', fields }
    }
    if (!res.ok) return FAILED
    const view = LimitsViewSchema.safeParse(await res.json())
    return view.success ? { ok: true, view: view.data } : FAILED
  } catch {
    return FAILED
  }
}
