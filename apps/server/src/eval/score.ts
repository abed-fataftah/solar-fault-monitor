// Scores one evaluation run from raw facts (spec 0012, AC-6, AC-7, AC-8,
// AC-11). Pure: the run routes, the runner (through them) and the report all
// call this one function, and nothing it computes is ever stored.
import {
  EARLY_GRACE_MS,
  typeOrder,
  type Clearing,
  type EvalRunDto,
  type FaultDto,
  type PhoneLeg,
  type PhoneTiming,
  type PushEventKind,
  type PushReceiptDto,
  type PushSendDto,
  type RunOutcome,
  type ScoredRunDto,
} from '@solar/shared'

export type ScoreInput = {
  readonly run: EvalRunDto
  /** Every run of the run's session (for the previous demo step). */
  readonly sessionRuns: readonly EvalRunDto[]
  /** Faults opened around the session; any superset is fine. */
  readonly faults: readonly FaultDto[]
  readonly sends: readonly PushSendDto[]
  readonly receipts: readonly PushReceiptDto[]
  /** Stands in for `ended_at` while the run is open. */
  readonly now: Date
}

const t = (iso: string): number => Date.parse(iso)
const tOrNull = (iso: string | null): number | null => (iso === null ? null : Date.parse(iso))
const diff = (end: number | null, start: number | null): number | null =>
  end === null || start === null ? null : end - start

/** Opened order, ties by type order, then id (AC-6). */
export const byOpened = (a: FaultDto, b: FaultDto): number =>
  t(a.openedAt) - t(b.openedAt) || typeOrder(a.type) - typeOrder(b.type) || a.id - b.id

const sortFaults = (faults: readonly FaultDto[]): readonly FaultDto[] => faults.toSorted(byOpened)

const opensIn = (fault: FaultDto, from: number, to: number): boolean => {
  const at = t(fault.openedAt)
  return at >= from && at <= to
}

/** The detection window of a trial: `[started − 3 s, started + window_s]`. */
export const detectionWindow = (
  run: EvalRunDto,
): { readonly from: number; readonly to: number } => {
  const start = t(run.startedAt)
  return { from: start - EARLY_GRACE_MS, to: start + (run.windowS ?? 0) * 1000 }
}

/** The first fault in the window of the expected type and mode, or null. */
export const findMatch = (run: EvalRunDto, faults: readonly FaultDto[]): FaultDto | null => {
  if (run.kind !== 'trial') return null
  const { from, to } = detectionWindow(run)
  return (
    sortFaults(faults).find(
      (f) => opensIn(f, from, to) && f.type === run.expectedType && f.demo === run.demo,
    ) ?? null
  )
}

const runEnd = (run: EvalRunDto, now: Date): number => tOrNull(run.endedAt) ?? now.getTime()

type Detection = {
  readonly outcome: Extract<
    RunOutcome,
    'detected' | 'late' | 'wrong_mode' | 'misclassified' | 'missed'
  >
  readonly match: FaultDto | null
  readonly misclassifiedAs: FaultDto | null
}

const detect = (
  run: EvalRunDto,
  faults: readonly FaultDto[],
  previousStep: FaultDto | null,
  end: number,
): Detection => {
  const sorted = sortFaults(faults)
  const { from, to } = detectionWindow(run)
  const inWindow = sorted.filter((f) => opensIn(f, from, to))
  const sameType = (f: FaultDto) => f.type === run.expectedType

  const match = inWindow.find((f) => sameType(f) && f.demo === run.demo)
  if (match !== undefined) return { outcome: 'detected', match, misclassifiedAs: null }

  const late = sorted.find(
    (f) => sameType(f) && f.demo === run.demo && t(f.openedAt) > to && t(f.openedAt) < end,
  )
  if (late !== undefined) return { outcome: 'late', match: late, misclassifiedAs: null }

  if (inWindow.some(sameType)) return { outcome: 'wrong_mode', match: null, misclassifiedAs: null }

  const other = inWindow.find((f) => !sameType(f) && f.id !== previousStep?.id)
  if (other !== undefined) return { outcome: 'misclassified', match: null, misclassifiedAs: other }

  return { outcome: 'missed', match: null, misclassifiedAs: null }
}

const clearingOf = (
  run: EvalRunDto,
  match: FaultDto,
): { readonly clearing: Clearing; readonly clearMs: number | null } => {
  const restored = tOrNull(run.restoredAt)
  if (restored === null) return { clearing: 'not_restored', clearMs: null }
  const cleared = tOrNull(match.clearedAt)
  if (cleared !== null && cleared < restored) {
    return { clearing: 'cleared_before_restore', clearMs: null }
  }
  if (cleared !== null && cleared <= restored + (run.clearWindowS ?? 0) * 1000) {
    return { clearing: 'cleared', clearMs: cleared - restored }
  }
  return { clearing: 'not_cleared', clearMs: null }
}

/** The leg of one phone for one event of one fault. */
const phoneLeg = (
  fault: FaultDto,
  event: PushEventKind,
  subscriptionId: number | null,
  sends: readonly PushSendDto[],
  receipts: readonly PushReceiptDto[],
): PhoneLeg => {
  const mine = sends
    .filter(
      (s) => s.faultId === fault.id && s.event === event && s.subscriptionId === subscriptionId,
    )
    .toSorted((a, b) => a.attempt - b.attempt || a.id - b.id)
  const send = mine.find((s) => s.accepted) ?? null
  const receipt =
    subscriptionId === null
      ? null
      : (receipts.find(
          (r) => r.faultId === fault.id && r.event === event && r.subscriptionId === subscriptionId,
        ) ?? null)
  const from = event === 'started' ? fault.openedAt : fault.clearedAt
  return {
    send,
    attempts: mine.length,
    receipt,
    serverToPushMs: diff(tOrNull(send?.sentAt ?? null), tOrNull(from)),
    deliveryMs: diff(tOrNull(receipt?.receivedAt ?? null), tOrNull(send?.sentAt ?? null)),
    retried: send?.attempt === 2,
  }
}

/** One row per phone that was sent to or answered for this fault, by subscription id. */
export const phoneTimings = (
  fault: FaultDto,
  sends: readonly PushSendDto[],
  receipts: readonly PushReceiptDto[],
): readonly PhoneTiming[] => {
  const forFault = [
    ...sends.filter((s) => s.faultId === fault.id),
    ...receipts.filter((r) => r.faultId === fault.id),
  ]
  const phones = new Map(forFault.map((row) => [row.subscriptionId, row.platform]))
  return [...phones.entries()]
    .toSorted(([a], [b]) => (a ?? 0) - (b ?? 0))
    .map(([subscriptionId, platform]) => {
      const started = phoneLeg(fault, 'started', subscriptionId, sends, receipts)
      const cleared = phoneLeg(fault, 'cleared', subscriptionId, sends, receipts)
      return {
        subscriptionId,
        platform,
        started,
        cleared,
        alertMs: diff(tOrNull(started.receipt?.receivedAt ?? null), t(fault.detectedAt)),
        backToNormalMs: cleared.deliveryMs,
      }
    })
}

const settledOutcome = (run: EvalRunDto): RunOutcome | null => {
  if (run.endedAt === null) return 'pending'
  if (run.invalid) return 'invalid'
  if (run.aborted) return 'aborted'
  return null
}

const empty = {
  early: false,
  match: null,
  misclassifiedAs: null,
  candidates: [],
  extraFaults: [],
  reopened: [],
  falseAlarms: [],
  clearing: null,
  clearMs: null,
  handoverMs: null,
  stimulusToDetectionMs: null,
  uploadMs: null,
  phones: [],
  sends: [],
  receipts: [],
} as const satisfies Omit<ScoredRunDto, 'run' | 'outcome'>

const scoreQuiet = (input: ScoreInput): ScoredRunDto => {
  const { run, faults, now } = input
  const start = t(run.startedAt)
  const falseAlarms = sortFaults(faults).filter((f) => opensIn(f, start, runEnd(run, now)))
  return { ...empty, run, outcome: settledOutcome(run) ?? 'quiet', falseAlarms: [...falseAlarms] }
}

const scoreTrial = (input: ScoreInput): ScoredRunDto => {
  const { run, sessionRuns, faults, sends, receipts, now } = input
  const end = runEnd(run, now)
  const previousRun =
    run.chainFrom === null ? undefined : sessionRuns.find((r) => r.id === run.chainFrom)
  const previousStep = previousRun === undefined ? null : findMatch(previousRun, faults)

  const { outcome, match, misclassifiedAs } = detect(run, faults, previousStep, end)
  const { from, to } = detectionWindow(run)
  const sorted = sortFaults(faults)
  const candidates = sorted.filter((f) => opensIn(f, from, to))

  // A fault in the trial that is not the answer (AC-8).
  const matchCleared = tOrNull(match?.clearedAt ?? null)
  const isReopen = (f: FaultDto): boolean =>
    match !== null &&
    f.id !== match.id &&
    f.type === match.type &&
    matchCleared !== null &&
    t(f.openedAt) >= matchCleared
  const inTrial = sorted.filter((f) => opensIn(f, from, end))
  const reopened = inTrial.filter(isReopen)
  const extraFaults = inTrial.filter(
    (f) =>
      f.id !== match?.id &&
      f.id !== misclassifiedAs?.id &&
      f.id !== previousStep?.id &&
      !isReopen(f),
  )

  const clearing = match !== null && run.demo === false ? clearingOf(run, match) : null
  const handoverMs =
    match !== null && run.demo === true
      ? diff(tOrNull(match.clearedAt), tOrNull(run.restoredAt))
      : null

  const matchSends = match === null ? [] : sends.filter((s) => s.faultId === match.id)
  const matchReceipts = match === null ? [] : receipts.filter((r) => r.faultId === match.id)

  return {
    run,
    outcome: settledOutcome(run) ?? outcome,
    early: match !== null && outcome === 'detected' && t(match.openedAt) < t(run.startedAt),
    match,
    misclassifiedAs,
    candidates: [...candidates],
    extraFaults: [...extraFaults],
    reopened: [...reopened],
    falseAlarms: [],
    clearing: clearing?.clearing ?? null,
    clearMs: clearing?.clearMs ?? null,
    handoverMs,
    // Real board faults only: the demo button has no physical stimulus (AC-11).
    stimulusToDetectionMs:
      match === null || run.demo === true ? null : t(match.detectedAt) - t(run.startedAt),
    uploadMs: match === null ? null : t(match.openedAt) - t(match.detectedAt),
    phones: match === null ? [] : [...phoneTimings(match, sends, receipts)],
    sends: matchSends.toSorted((a, b) => a.id - b.id),
    receipts: matchReceipts.toSorted((a, b) => a.id - b.id),
  }
}

export const scoreRun = (input: ScoreInput): ScoredRunDto =>
  input.run.kind === 'quiet' ? scoreQuiet(input) : scoreTrial(input)

/** Outcomes that count in rates and the plan: scored, valid, ended, not aborted. */
export const isScored = (outcome: RunOutcome): boolean =>
  outcome === 'detected' ||
  outcome === 'late' ||
  outcome === 'wrong_mode' ||
  outcome === 'misclassified' ||
  outcome === 'missed'
