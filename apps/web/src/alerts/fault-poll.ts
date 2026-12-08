// Polling rules of the alert card page (spec 0005, AC-13).
import { isNotFound } from '@/api'

/** The free server may be asleep: give the first fetch time to wake it. */
export const WAKE_TIMEOUT_MS = 65_000
/** While the fault is open, until feature 7's stream replaces polling. */
export const POLL_MS = 5000

/** Polls only while the fault is open and the id exists. */
export const pollInterval = (
  detail: { readonly fault: { readonly clearedAt: string | null } } | undefined,
  error: unknown,
): number | false => (detail?.fault.clearedAt ? false : isNotFound(error) ? false : POLL_MS)
