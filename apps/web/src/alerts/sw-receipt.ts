// The push receipt (spec 0012, AC-10): after a notification shows, the service
// worker tells the server once, so delivery can be timed per phone. One try,
// 5 s timeout, no retry, and every failure is swallowed: a receipt must never
// stop or delay the notification.
import { API_ROUTES, type PushPayload, type PushReceiptBody } from '@solar/shared'

export const RECEIPT_TIMEOUT_MS = 5000

/** The receipt body for a payload, or null when it carries no fault or event (or is a fallback). */
export const receiptBody = (
  payload: PushPayload | null,
  endpoint: string | undefined,
): PushReceiptBody | null =>
  payload === null ||
  payload.faultId === undefined ||
  payload.event === undefined ||
  endpoint === undefined
    ? null
    : { faultId: payload.faultId, event: payload.event, endpoint }

export const sendReceipt = async (
  apiUrl: string,
  payload: PushPayload | null,
  getEndpoint: () => Promise<string | undefined>,
  fetcher: typeof fetch = fetch,
): Promise<void> => {
  try {
    if (payload?.faultId === undefined || payload.event === undefined) return
    const body = receiptBody(payload, await getEndpoint())
    if (body === null) return
    await fetcher(`${apiUrl}${API_ROUTES.pushReceipts}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(RECEIPT_TIMEOUT_MS),
    })
  } catch {
    // Swallowed on purpose: the notification already showed.
  }
}
