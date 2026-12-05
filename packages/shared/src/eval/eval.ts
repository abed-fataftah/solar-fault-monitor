// The fault detection evaluation contract (spec 0012): request bodies, the
// scored run, the report, and the constants the server, the runner and the
// report script all agree on.
import { z } from 'zod'
import { FaultTypeSchema, FAULT_TYPES, type BoardFaultType, type FaultType } from '../faults/faults'
import { LimitsSchema, type Limits } from '../readings/readings'
import { FaultDtoSchema } from '../api/api'

const isoTime = z.iso.datetime()
const id = z.number().int().positive()
const ms = z.number().nullable()

export const EVAL_RUN_KINDS = ['trial', 'quiet'] as const
export type EvalRunKind = (typeof EVAL_RUN_KINDS)[number]

export const QUIET_SCENARIOS = ['room_light', 'sun', 'dusk', 'full_cover', 'hand_wave'] as const
export const QuietScenarioSchema = z.enum(QUIET_SCENARIOS)
export type QuietScenario = z.infer<typeof QuietScenarioSchema>

export const PUSH_PLATFORMS = ['ios', 'android', 'other'] as const
export const PushPlatformSchema = z.enum(PUSH_PLATFORMS)
export type PushPlatform = z.infer<typeof PushPlatformSchema>

export const PUSH_EVENTS = ['started', 'cleared'] as const
export const PushEventKindSchema = z.enum(PUSH_EVENTS)
export type PushEventKind = z.infer<typeof PushEventKindSchema>

/** The demo button's step order (spec 0009, AC-3). A demo cycle always starts at overheat. */
export const DEMO_ORDER = [
  'overheat',
  'shading',
  'low_output',
  'panel_cut',
] as const satisfies readonly BoardFaultType[]

/** The step after `type` in a demo cycle, or null after the last one (or for offline). */
export const nextDemoStep = (type: FaultType): FaultType | null => {
  const index = (DEMO_ORDER as readonly FaultType[]).indexOf(type)
  return index < 0 ? null : (DEMO_ORDER[index + 1] ?? null)
}

/** A fault opening this long before the stimulus mark still counts (AC-6). */
export const EARLY_GRACE_MS = 3000

/** Detection and clear windows per expected type (AC-3). */
export const trialWindows = (
  type: FaultType,
  offlineAfterS: number,
): { readonly windowS: number; readonly clearWindowS: number } => {
  switch (type) {
    case 'overheat':
      return { windowS: 180, clearWindowS: 180 }
    case 'offline':
      return { windowS: offlineAfterS + 60, clearWindowS: 120 }
    case 'low_output':
    case 'panel_cut':
    case 'shading':
      return { windowS: 60, clearWindowS: 60 }
    default:
      return assertNever(type)
  }
}

const assertNever = (value: never): never => {
  throw new Error(`Unhandled value: ${String(value)}`)
}

/** Limits compared by value, key order ignored (AC-3 `limits_changed`). */
const canonicalLimits = (limits: Limits | null): string =>
  limits === null
    ? 'null'
    : JSON.stringify(Object.entries(limits).toSorted(([x], [y]) => x.localeCompare(y)))

export const sameLimits = (a: Limits | null, b: Limits | null): boolean =>
  canonicalLimits(a) === canonicalLimits(b)

/** Type order (AC terms): the order of `FAULT_TYPES`, used to break ties. */
export const typeOrder = (type: FaultType): number => FAULT_TYPES.indexOf(type)

/** The plan (AC-12, AC-14): scored trials wanted per type, real and demo. */
export const PLAN_REAL_PER_TYPE = 10
export const PLAN_DEMO_PER_TYPE = 5
export const planTarget = (type: FaultType, demo: boolean): number =>
  demo
    ? (DEMO_ORDER as readonly FaultType[]).includes(type)
      ? PLAN_DEMO_PER_TYPE
      : 0
    : PLAN_REAL_PER_TYPE

// ---------------------------------------------------------------- requests

const label = z.string().trim().min(1).max(80)
const note = z.string().trim().max(2000).optional()

/** `POST /api/eval/sessions`. */
export const EvalSessionStartSchema = z.object({ label, note })
export type EvalSessionStart = z.infer<typeof EvalSessionStartSchema>

/** `POST /api/eval/sessions/:id/exclude`: a reason is required to exclude. */
export const EvalExcludeBodySchema = z
  .object({ excluded: z.boolean(), reason: z.string().trim().min(1).max(500).optional() })
  .refine((body) => !body.excluded || body.reason !== undefined, {
    message: 'a reason is required to exclude a session',
    path: ['reason'],
  })
export type EvalExcludeBody = z.infer<typeof EvalExcludeBodySchema>

const EvalTrialStartSchema = z.object({
  kind: z.literal('trial'),
  expectedType: FaultTypeSchema,
  demo: z.boolean(),
  method: label,
  note,
  chainFrom: id.optional(),
})

const EvalQuietStartSchema = z.object({
  kind: z.literal('quiet'),
  quietScenario: QuietScenarioSchema,
  note,
})

/** `POST /api/eval/runs` (AC-3, AC-4, AC-5). */
export const EvalRunStartSchema = z
  .discriminatedUnion('kind', [EvalTrialStartSchema, EvalQuietStartSchema])
  .superRefine((body, ctx) => {
    if (body.kind !== 'trial') return
    if (body.demo && body.expectedType === 'offline') {
      ctx.addIssue({ code: 'custom', path: ['expectedType'], message: 'offline has no demo step' })
    }
    if (body.chainFrom !== undefined && !body.demo) {
      ctx.addIssue({ code: 'custom', path: ['chainFrom'], message: 'only a demo trial chains' })
    }
    if (body.demo && body.chainFrom === undefined && body.expectedType !== 'overheat') {
      ctx.addIssue({
        code: 'custom',
        path: ['expectedType'],
        message: 'a demo cycle always starts at overheat',
      })
    }
  })
export type EvalRunStart = z.infer<typeof EvalRunStartSchema>
export type EvalTrialStart = z.infer<typeof EvalTrialStartSchema>

/** `POST /api/eval/runs/:id/end`. */
export const EvalRunEndSchema = z.object({ aborted: z.boolean().optional() })

/** `POST /api/eval/runs/:id/invalidate`: a reason marks it invalid, `valid: true` undoes it. */
export const EvalInvalidateSchema = z.union([
  z.object({ reason: z.string().trim().min(1).max(500) }).strict(),
  z.object({ valid: z.literal(true) }).strict(),
])
export type EvalInvalidate = z.infer<typeof EvalInvalidateSchema>

/** `GET /api/eval/report?session=1&session=2`. */
export const EvalReportQuerySchema = z.object({
  session: z.array(z.coerce.number().int().positive()).optional(),
})

/** `POST /api/push/receipts`, from the service worker (AC-10). */
export const PushReceiptBodySchema = z.object({
  faultId: id,
  event: PushEventKindSchema,
  endpoint: z.url(),
})
export type PushReceiptBody = z.infer<typeof PushReceiptBodySchema>

export const EVAL_CONFLICT_REASONS = [
  'session_open',
  'run_open',
  'no_session',
  'fault_open',
  'demo_on',
  'dark',
  'limits_changed',
  'chain_broken',
  'run_not_open',
] as const
export type EvalConflictReason = (typeof EVAL_CONFLICT_REASONS)[number]

// ---------------------------------------------------------------- DTOs

export const EvalSessionDtoSchema = z.object({
  id,
  label: z.string(),
  note: z.string().nullable(),
  startedAt: isoTime,
  endedAt: isoTime.nullable(),
  limits: LimitsSchema.nullable(),
  offlineAfterS: z.number().int(),
  excluded: z.boolean(),
  excludeReason: z.string().nullable(),
})
export type EvalSessionDto = z.infer<typeof EvalSessionDtoSchema>

export const EvalRunDtoSchema = z.object({
  id,
  sessionId: id,
  kind: z.enum(EVAL_RUN_KINDS),
  expectedType: FaultTypeSchema.nullable(),
  demo: z.boolean().nullable(),
  method: z.string().nullable(),
  chainFrom: id.nullable(),
  quietScenario: QuietScenarioSchema.nullable(),
  windowS: z.number().int().nullable(),
  clearWindowS: z.number().int().nullable(),
  startedAt: isoTime,
  restoredAt: isoTime.nullable(),
  endedAt: isoTime.nullable(),
  aborted: z.boolean(),
  invalid: z.boolean(),
  invalidReason: z.string().nullable(),
  note: z.string().nullable(),
})
export type EvalRunDto = z.infer<typeof EvalRunDtoSchema>

export const PushSendDtoSchema = z.object({
  id,
  faultId: id,
  subscriptionId: id.nullable(),
  platform: PushPlatformSchema,
  event: PushEventKindSchema,
  attempt: z.number().int(),
  sentAt: isoTime,
  statusCode: z.number().int().nullable(),
  accepted: z.boolean(),
})
export type PushSendDto = z.infer<typeof PushSendDtoSchema>

export const PushReceiptDtoSchema = z.object({
  id,
  faultId: id,
  subscriptionId: id.nullable(),
  event: PushEventKindSchema,
  platform: PushPlatformSchema,
  receivedAt: isoTime,
})
export type PushReceiptDto = z.infer<typeof PushReceiptDtoSchema>

export const RUN_OUTCOMES = [
  'pending',
  'detected',
  'late',
  'wrong_mode',
  'misclassified',
  'missed',
  'aborted',
  'invalid',
  'quiet',
] as const
export type RunOutcome = (typeof RUN_OUTCOMES)[number]

export const CLEARINGS = [
  'cleared',
  'cleared_before_restore',
  'not_cleared',
  'not_restored',
] as const
export type Clearing = (typeof CLEARINGS)[number]

/** One push event (started or cleared) to one phone. */
export const PhoneLegSchema = z.object({
  /** The accepted send, if any. */
  send: PushSendDtoSchema.nullable(),
  attempts: z.number().int(),
  receipt: PushReceiptDtoSchema.nullable(),
  /** accepted `sent_at − opened_at` (started) or `− cleared_at` (cleared). */
  serverToPushMs: ms,
  /** `receipt.received_at − send.sent_at`. */
  deliveryMs: ms,
  /** The accepted send was the retry. */
  retried: z.boolean(),
})
export type PhoneLeg = z.infer<typeof PhoneLegSchema>

/** One phone (subscription) for one matched fault (AC-11). */
export const PhoneTimingSchema = z.object({
  subscriptionId: id.nullable(),
  platform: PushPlatformSchema,
  started: PhoneLegSchema,
  cleared: PhoneLegSchema,
  /** The headline: started `receipt.received_at − detected_at`. */
  alertMs: ms,
  /** Cleared `receipt.received_at − ` accepted cleared `sent_at`. */
  backToNormalMs: ms,
})
export type PhoneTiming = z.infer<typeof PhoneTimingSchema>

export const ScoredRunDtoSchema = z.object({
  run: EvalRunDtoSchema,
  outcome: z.enum(RUN_OUTCOMES),
  /** The match opened before the stimulus mark, inside the grace. */
  early: z.boolean(),
  /** The detected or late fault. */
  match: FaultDtoSchema.nullable(),
  misclassifiedAs: FaultDtoSchema.nullable(),
  /** Every fault opened in the detection window. */
  candidates: z.array(FaultDtoSchema),
  extraFaults: z.array(FaultDtoSchema),
  reopened: z.array(FaultDtoSchema),
  falseAlarms: z.array(FaultDtoSchema),
  clearing: z.enum(CLEARINGS).nullable(),
  clearMs: ms,
  handoverMs: ms,
  stimulusToDetectionMs: ms,
  uploadMs: ms,
  phones: z.array(PhoneTimingSchema),
  sends: z.array(PushSendDtoSchema),
  receipts: z.array(PushReceiptDtoSchema),
})
export type ScoredRunDto = z.infer<typeof ScoredRunDtoSchema>

/** `GET /api/eval/state`. */
export const EvalStateDtoSchema = z.object({
  session: EvalSessionDtoSchema.nullable(),
  openRun: ScoredRunDtoSchema.nullable(),
  lastRun: ScoredRunDtoSchema.nullable(),
})
export type EvalStateDto = z.infer<typeof EvalStateDtoSchema>

// ---------------------------------------------------------------- report

export const StatsSchema = z.object({
  n: z.number().int(),
  median: ms,
  min: ms,
  max: ms,
  mean: ms,
  /** Values below zero, kept as they are and counted. */
  negative: z.number().int(),
})
export type Stats = z.infer<typeof StatsSchema>

export const RateSchema = z.object({
  k: z.number().int(),
  n: z.number().int(),
  rate: z.number().nullable(),
  low: z.number().nullable(),
  high: z.number().nullable(),
})
export type Rate = z.infer<typeof RateSchema>

const typeDemo = { type: FaultTypeSchema, demo: z.boolean() }

export const DetectionRowSchema = z.object({
  ...typeDemo,
  trials: z.number().int(),
  detected: z.number().int(),
  early: z.number().int(),
  late: z.number().int(),
  wrongMode: z.number().int(),
  misclassified: z.number().int(),
  missed: z.number().int(),
  rate: RateSchema,
})

export const CONFUSION_NONE = 'none'
export const ConfusionSchema = z.object({
  demo: z.boolean(),
  /** Column heads: every fault type in type order, then "none". */
  columns: z.array(z.union([FaultTypeSchema, z.literal(CONFUSION_NONE)])),
  rows: z.array(z.object({ expected: FaultTypeSchema, counts: z.array(z.number().int()) })),
})

export const ExtraRowSchema = z.object({
  type: FaultTypeSchema,
  extraReal: z.number().int(),
  extraDemo: z.number().int(),
  reopened: z.number().int(),
})

export const QuietRowSchema = z.object({
  /** A scenario, or "all" for the overall row. */
  scenario: z.union([QuietScenarioSchema, z.literal('all')]),
  runs: z.number().int(),
  hours: z.number(),
  count: z.number().int(),
  perHour: z.number().nullable(),
  /** 3 ÷ hours when the count is zero (the rule of three). */
  upperBound: z.number().nullable(),
  offline: z.number().int(),
})

export const QuietAlarmSchema = z.object({
  runId: id,
  scenario: QuietScenarioSchema,
  fault: FaultDtoSchema,
})

export const TimingRowSchema = z.object({
  ...typeDemo,
  platform: PushPlatformSchema,
  alert: StatsSchema,
})

export const StageRowSchema = z.object({
  ...typeDemo,
  stimulusToDetection: StatsSchema,
  upload: StatsSchema,
  serverToPush: StatsSchema,
  delivery: StatsSchema,
  alert: StatsSchema,
})

export const ClearingRowSchema = z.object({
  type: FaultTypeSchema,
  cleared: z.number().int(),
  clearedBeforeRestore: z.number().int(),
  notCleared: z.number().int(),
  notRestored: z.number().int(),
  clearTime: StatsSchema,
})

export const HandoverRowSchema = z.object({ type: FaultTypeSchema, handover: StatsSchema })

export const PlatformRowSchema = z.object({
  platform: PushPlatformSchema,
  acceptedSends: z.number().int(),
  receipts: z.number().int(),
  coverage: z.number().nullable(),
  retried: z.number().int(),
  backToNormal: StatsSchema,
})

export const ProgressRowSchema = z.object({
  ...typeDemo,
  done: z.number().int(),
  target: z.number().int(),
})
export type ProgressRow = z.infer<typeof ProgressRowSchema>

export const ReceiptRowSchema = z.object({
  receipt: PushReceiptDtoSchema,
  faultType: FaultTypeSchema,
  faultDemo: z.boolean(),
  runId: id.nullable(),
  send: PushSendDtoSchema.nullable(),
  serverToPushMs: ms,
  deliveryMs: ms,
  /** Started receipts only: `received_at − detected_at`. */
  alertMs: ms,
})

/** `GET /api/eval/report` (AC-13): everything the report script writes. */
export const EvalReportDtoSchema = z.object({
  sessions: z.array(EvalSessionDtoSchema),
  /** The included sessions did not all use the same limits. */
  limitsDiffer: z.boolean(),
  runs: z.array(ScoredRunDtoSchema),
  detection: z.array(DetectionRowSchema),
  confusion: z.array(ConfusionSchema),
  extras: z.array(ExtraRowSchema),
  quiet: z.array(QuietRowSchema),
  quietAlarms: z.array(QuietAlarmSchema),
  alertTimes: z.array(TimingRowSchema),
  stages: z.array(StageRowSchema),
  negativeValues: z.number().int(),
  clearing: z.array(ClearingRowSchema),
  handover: z.array(HandoverRowSchema),
  platforms: z.array(PlatformRowSchema),
  receipts: z.array(ReceiptRowSchema),
  progress: z.array(ProgressRowSchema),
  excludedSessions: z.array(EvalSessionDtoSchema),
  invalidRuns: z.array(EvalRunDtoSchema),
  abortedRuns: z.array(EvalRunDtoSchema),
  betweenRunFaults: z.array(FaultDtoSchema),
})
export type EvalReportDto = z.infer<typeof EvalReportDtoSchema>
