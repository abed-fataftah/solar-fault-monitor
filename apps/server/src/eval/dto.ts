// Evaluation rows to the shared DTOs (spec 0012).
import type { EvalRunDto, EvalSessionDto, PushReceiptDto, PushSendDto } from '@solar/shared'
import type { EvalRunRow, EvalSessionRow, PushReceiptRow, PushSendRow } from '../db/schema.ts'

const iso = (date: Date): string => date.toISOString()
const isoOrNull = (date: Date | null): string | null => (date === null ? null : iso(date))

export const toSessionDto = (row: EvalSessionRow): EvalSessionDto => ({
  id: row.id,
  label: row.label,
  note: row.note,
  startedAt: iso(row.startedAt),
  endedAt: isoOrNull(row.endedAt),
  limits: row.limits,
  offlineAfterS: row.offlineAfterS,
  excluded: row.excluded,
  excludeReason: row.excludeReason,
})

export const toRunDto = (row: EvalRunRow): EvalRunDto => ({
  id: row.id,
  sessionId: row.sessionId,
  kind: row.kind,
  expectedType: row.expectedType,
  demo: row.demo,
  method: row.method,
  chainFrom: row.chainFrom,
  quietScenario: row.quietScenario,
  windowS: row.windowS,
  clearWindowS: row.clearWindowS,
  startedAt: iso(row.startedAt),
  restoredAt: isoOrNull(row.restoredAt),
  endedAt: isoOrNull(row.endedAt),
  aborted: row.aborted,
  invalid: row.invalid,
  invalidReason: row.invalidReason,
  note: row.note,
})

export const toSendDto = (row: PushSendRow): PushSendDto => ({
  id: row.id,
  faultId: row.faultId,
  subscriptionId: row.subscriptionId,
  platform: row.platform,
  event: row.event,
  attempt: row.attempt,
  sentAt: iso(row.sentAt),
  statusCode: row.statusCode,
  accepted: row.accepted,
})

export const toReceiptDto = (row: PushReceiptRow): PushReceiptDto => ({
  id: row.id,
  faultId: row.faultId,
  subscriptionId: row.subscriptionId,
  event: row.event,
  platform: row.platform,
  receivedAt: iso(row.receivedAt),
})
