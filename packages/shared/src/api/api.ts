// App facing payloads (spec 0002, "API surface"). The server builds these,
// the app reads them; both typecheck against the same schemas.
import { z } from 'zod'
import {
  BOARD_FAULT_BITS,
  FaultTypeSchema,
  MetricUnitSchema,
  SeveritySchema,
  type FaultType,
  type MetricUnit,
} from '../faults/faults'
import { LimitsViewSchema } from '../limits/limits'
import { LimitsSchema } from '../readings/readings'
import { interpolate } from '../text/text'
import ar from '../../locales/ar.json'
import en from '../../locales/en.json'

export const LOCALES = ['ar', 'en'] as const
export const LocaleSchema = z.enum(LOCALES)
export type Locale = z.infer<typeof LocaleSchema>

const isoTime = z.iso.datetime()
const id = z.number().int().positive()

export const ReadingDtoSchema = z.object({
  id,
  receivedAt: isoTime,
  voltageV: z.number(),
  currentA: z.number(),
  /** V × A rounded to 2 decimals; informational only. */
  wattageW: z.number(),
  tempC: z.number(),
  lightPct: z.number(),
  dustPct: z.number(),
  dark: z.boolean(),
  demo: z.boolean(),
  /** The board's faults only, never `offline`. Show faults from `openFaults` and `fault` events. */
  faultTypes: z.array(z.enum(BOARD_FAULT_BITS)),
})
export type ReadingDto = z.infer<typeof ReadingDtoSchema>

export const FaultDtoSchema = z.object({
  id,
  type: FaultTypeSchema,
  demo: z.boolean(),
  severity: SeveritySchema,
  metricUnit: MetricUnitSchema,
  triggerValue: z.number(),
  limitValue: z.number().nullable(),
  worstValue: z.number(),
  detectedAt: isoTime,
  openedAt: isoTime,
  pushSentAt: isoTime.nullable(),
  clearedAt: isoTime.nullable(),
})
export type FaultDto = z.infer<typeof FaultDtoSchema>

export const BoardStatusSchema = z.object({
  online: z.boolean(),
  lastSeenAt: isoTime.nullable(),
  dark: z.boolean(),
  demo: z.boolean(),
  limits: LimitsSchema.nullable(),
})
export type BoardStatus = z.infer<typeof BoardStatusSchema>

/** `GET /api/readings/latest`. */
export const LiveSnapshotSchema = z.object({
  board: BoardStatusSchema,
  reading: ReadingDtoSchema.nullable(),
  openFaults: z.array(FaultDtoSchema),
})
export type LiveSnapshot = z.infer<typeof LiveSnapshotSchema>

/** `GET /api/stream` events: the SSE `event:` name and its JSON `data:`. */
export const SseEventSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('reading'), data: ReadingDtoSchema }),
  z.object({ event: z.literal('fault'), data: FaultDtoSchema }),
  z.object({ event: z.literal('board'), data: BoardStatusSchema }),
  // After every limits save, so other phones update (spec 0014, AC-4).
  z.object({ event: z.literal('limits'), data: LimitsViewSchema }),
  // Every 20 s, so the app can tell a quiet board from a dead link (spec 0006).
  z.object({ event: z.literal('ping'), data: z.object({}).strict() }),
])
export type SseEvent = z.infer<typeof SseEventSchema>
export type SseEventName = SseEvent['event']

export const FAULT_PAGE_LIMIT_DEFAULT = 30
export const FAULT_PAGE_LIMIT_MAX = 100

/** `GET /api/faults` query string. `demo` left out means real and demo faults. */
export const FaultsQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(FAULT_PAGE_LIMIT_MAX).default(FAULT_PAGE_LIMIT_DEFAULT),
  demo: z.stringbool().optional(),
})
export type FaultsQuery = z.infer<typeof FaultsQuerySchema>

/** Newest first by id; `nextCursor` is the id to pass as `cursor` for the next page. */
export const FaultPageSchema = z.object({
  items: z.array(FaultDtoSchema),
  nextCursor: id.nullable(),
})
export type FaultPage = z.infer<typeof FaultPageSchema>

/**
 * Capped at the largest safe integer, so an id too big to look up is refused
 * as invalid (422 on the route, "not found" on the alert card), never a 500 (AC-10).
 */
export const FaultIdParamSchema = z.object({
  id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})

/** `GET /api/faults/:id`. */
export const FaultDetailSchema = z.object({
  fault: FaultDtoSchema,
  openReading: ReadingDtoSchema.nullable(),
  clearReading: ReadingDtoSchema.nullable(),
})
export type FaultDetail = z.infer<typeof FaultDetailSchema>

/** Push service hosts the server will call (spec 0005, AC-9). */
const PUSH_HOSTS_EXACT = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
] as const
const PUSH_HOST_SUFFIXES = ['.push.apple.com', '.notify.windows.com'] as const

/** True for an `https` URL on a known push service, so the server never calls an internal address. */
export const isPushEndpoint = (endpoint: string): boolean => {
  if (!URL.canParse(endpoint)) return false
  const { protocol, hostname } = new URL(endpoint)
  return (
    protocol === 'https:' &&
    ((PUSH_HOSTS_EXACT as readonly string[]).includes(hostname) ||
      PUSH_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix)))
  )
}

/** Real endpoints run a few hundred characters; the keys are 87 and 22 in base64url. */
const PUSH_ENDPOINT_MAX = 2048
const PUSH_KEY_MAX = 256

/** `POST /api/push/subscribe`: upsert on `endpoint`, sent on every app open. */
export const PushSubscribeBodySchema = z.object({
  endpoint: z
    .url()
    .max(PUSH_ENDPOINT_MAX)
    .refine(isPushEndpoint, 'endpoint must be https on a known push service'),
  keys: z.object({
    p256dh: z.string().min(1).max(PUSH_KEY_MAX),
    auth: z.string().min(1).max(PUSH_KEY_MAX),
  }),
  locale: LocaleSchema,
})
export type PushSubscribeBody = z.infer<typeof PushSubscribeBodySchema>

/** `POST /api/push/unsubscribe`: answers ok also when the endpoint is unknown. */
export const PushUnsubscribeBodySchema = z.object({ endpoint: z.url().max(PUSH_ENDPOINT_MAX) })
export type PushUnsubscribeBody = z.infer<typeof PushUnsubscribeBodySchema>

/** The URL a push opens: one alert card. */
export const FAULT_URL_PATTERN = /^\/faults\/\d+$/
export const faultUrl = (faultId: number): string => `/faults/${faultId}`

/** The JSON a push carries; the service worker parses it with this schema (spec 0005). */
export const PushPayloadSchema = z.object({
  title: z.string(),
  body: z.string(),
  tag: FaultTypeSchema,
  url: z.string().regex(FAULT_URL_PATTERN),
  lang: LocaleSchema,
  dir: z.enum(['rtl', 'ltr']),
  /** The fault and event this push is for, so the service worker can send a receipt (spec 0012, AC-10). */
  faultId: id.optional(),
  event: z.enum(['started', 'cleared']).optional(),
})
export type PushPayload = z.infer<typeof PushPayloadSchema>

export const LOCALE_DIR: Readonly<Record<Locale, PushPayload['dir']>> = { ar: 'rtl', en: 'ltr' }

/** Every API error body: `{ ok: false, error }`, with Zod `issues` on a 422. */
export type ApiError = {
  readonly ok: false
  readonly error:
    | 'unauthorized'
    | 'too_large'
    | 'invalid_reading'
    | 'invalid_body'
    | 'not_found'
    | 'conflict'
    | 'internal'
  /** Why a 409 `conflict` was refused (spec 0012). */
  readonly reason?: string
  /** The open faults behind a `fault_open` conflict. */
  readonly faultIds?: readonly number[]
  readonly issues?: readonly {
    readonly path: readonly (string | number)[]
    readonly message: string
  }[]
}

export const OkResponseSchema = z.object({ ok: z.literal(true) })
export type OkResponse = z.infer<typeof OkResponseSchema>

/**
 * Online = a reading has been seen and no `offline` fault is open.
 * One definition for the badge and the fault, so they never disagree.
 */
export const isOnline = (
  lastSeenAt: Date | string | null,
  openFaultTypes: readonly FaultType[],
): boolean => lastSeenAt !== null && !openFaultTypes.includes('offline')

/** Decimals per unit, as on the serial line. */
export const UNIT_DECIMALS: Readonly<Record<MetricUnit, number>> = {
  V: 2,
  A: 3,
  W: 2,
  '°C': 1,
  '%': 0,
  s: 0,
}

/** The seconds unit per language, from the locale files' `time.s` (spec 0011 review). */
const SECONDS: Readonly<Record<Locale, string>> = { ar: ar.time.s, en: en.time.s }

/**
 * Formats a value with its unit for cards and pushes. Western digits in both
 * languages, no grouping, and no Intl (its Arabic output adds direction marks
 * that differ by runtime). V, A, W, °C and % stay Latin in both languages
 * (spec 0004); seconds use the language's `time.s` unit, like every duration.
 */
export const formatValue = (value: number, unit: MetricUnit, locale: Locale): string => {
  const number = formatNumber(value, unit)
  if (unit === 's') return interpolate(SECONDS[locale], { count: number })
  return unit === '%' ? `${number}%` : `${number} ${unit}`
}

/**
 * The number alone, with the unit's decimals (`12.38`), for tiles that show
 * the unit in its own span. Same digits as `formatValue`.
 */
export const formatNumber = (value: number, unit: MetricUnit): string => {
  const text = value.toFixed(UNIT_DECIMALS[unit])
  return /^-0(\.0+)?$/.test(text) ? text.slice(1) : text
}
