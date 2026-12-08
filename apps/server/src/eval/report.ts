// The evaluation report (spec 0012, AC-8, AC-11, AC-13). Pure: scores every
// ended run of the included sessions with `score.ts` and aggregates. The same
// input always gives the same output (ordering is by type order, then id).
import {
  CONFUSION_NONE,
  FAULT_TYPES,
  PUSH_PLATFORMS,
  QUIET_SCENARIOS,
  planTarget,
  sameLimits,
  type EvalReportDto,
  type EvalSessionDto,
  type FaultDto,
  type FaultType,
  type PhoneTiming,
  type PushPlatform,
  type Rate,
  type ScoredRunDto,
  type Stats,
} from '@solar/shared'
import { isScored, scoreRun } from './score.ts'
import type { SessionData } from './store.ts'

export type ReportInput = {
  readonly included: readonly SessionData[]
  /** Every session, for the excluded list. */
  readonly allSessions: readonly EvalSessionDto[]
  readonly now: Date
}

const t = (iso: string): number => Date.parse(iso)
const HOUR_MS = 3_600_000
const Z = 1.96

/** n, median (mean of the two middle values when n is even), min, max, mean, negatives (AC-11). */
export const stats = (values: readonly (number | null)[]): Stats => {
  const xs = values.flatMap((v) => (v === null ? [] : [v])).toSorted((a, b) => a - b)
  const n = xs.length
  if (n === 0) return { n: 0, median: null, min: null, max: null, mean: null, negative: 0 }
  const mid = Math.floor(n / 2)
  const median = n % 2 === 1 ? (xs[mid] ?? 0) : ((xs[mid - 1] ?? 0) + (xs[mid] ?? 0)) / 2
  return {
    n,
    median,
    min: xs[0] ?? null,
    max: xs[n - 1] ?? null,
    mean: xs.reduce((sum, x) => sum + x, 0) / n,
    negative: xs.filter((x) => x < 0).length,
  }
}

/** The rate k / n with its Wilson score 95% interval. */
export const wilson = (k: number, n: number): Rate => {
  if (n === 0) return { k, n, rate: null, low: null, high: null }
  const p = k / n
  const z2 = Z * Z
  const denom = 1 + z2 / n
  const center = (p + z2 / (2 * n)) / denom
  const half = (Z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom
  return { k, n, rate: p, low: Math.max(0, center - half), high: Math.min(1, center + half) }
}

const byId = <T extends { readonly id: number }>(a: T, b: T): number => a.id - b.id
const isTrial = (r: ScoredRunDto): boolean => r.run.kind === 'trial'
const MODES = [false, true] as const

/** Faults opened inside a session's own span (not its grace). */
const insideSession = (data: SessionData, now: Date) => {
  const from = t(data.session.startedAt)
  const to = data.session.endedAt === null ? now.getTime() : t(data.session.endedAt)
  return data.faults.filter((f) => t(f.openedAt) >= from && t(f.openedAt) <= to)
}

/** Faults in a session that fall in no run (AC-8): listed, counted nowhere. */
const betweenRuns = (data: SessionData, now: Date): readonly FaultDto[] =>
  insideSession(data, now).filter(
    (f) =>
      !data.runs.some((r) => {
        const from = t(r.startedAt) - (r.kind === 'trial' ? 3000 : 0)
        const to = r.endedAt === null ? now.getTime() : t(r.endedAt)
        return t(f.openedAt) >= from && t(f.openedAt) <= to
      }),
  )

/** Platform `other` is listed apart and left out of headline tables (AC-11). */
const headline = (p: PhoneTiming): boolean => p.platform !== 'other'

const columns = [...FAULT_TYPES, CONFUSION_NONE] as const

/** The confusion column a scored trial lands in. */
const answerOf = (r: ScoredRunDto): (typeof columns)[number] => {
  switch (r.outcome) {
    case 'misclassified':
      return r.misclassifiedAs?.type ?? CONFUSION_NONE
    case 'missed':
      return CONFUSION_NONE
    default:
      return r.run.expectedType ?? CONFUSION_NONE
  }
}

export const buildReport = ({ included, allSessions, now }: ReportInput): EvalReportDto => {
  const sessions = included.map((d) => d.session).toSorted(byId)
  const runs = included
    .flatMap((data) =>
      data.runs
        .filter((r) => r.endedAt !== null)
        .map((run) =>
          scoreRun({
            run,
            sessionRuns: data.runs,
            faults: data.faults,
            sends: data.sends,
            receipts: data.receipts,
            now,
          }),
        ),
    )
    .toSorted((a, b) => a.run.id - b.run.id)

  const scoredTrials = runs.filter((r) => isTrial(r) && isScored(r.outcome))
  const trialsOf = (type: FaultType, demo: boolean) =>
    scoredTrials.filter((r) => r.run.expectedType === type && r.run.demo === demo)
  const typeModes = MODES.flatMap((demo) =>
    FAULT_TYPES.filter((type) => planTarget(type, demo) > 0 || trialsOf(type, demo).length > 0).map(
      (type) => ({ type, demo }),
    ),
  )
  const withMatch = scoredTrials.filter((r) => r.match !== null)
  // ---- detection and confusion
  const detection = typeModes.map(({ type, demo }) => {
    const trials = trialsOf(type, demo)
    const count = (outcome: ScoredRunDto['outcome']) =>
      trials.filter((r) => r.outcome === outcome).length
    const detected = count('detected')
    return {
      type,
      demo,
      trials: trials.length,
      detected,
      early: trials.filter((r) => r.early).length,
      late: count('late'),
      wrongMode: count('wrong_mode'),
      misclassified: count('misclassified'),
      missed: count('missed'),
      rate: wilson(detected, trials.length),
    }
  })

  const confusion = MODES.map((demo) => ({
    demo,
    columns: [...columns],
    rows: typeModes
      .filter((tm) => tm.demo === demo)
      .map(({ type }) => ({
        expected: type,
        counts: columns.map(
          (col) => trialsOf(type, demo).filter((r) => answerOf(r) === col).length,
        ),
      })),
  }))

  const extras = FAULT_TYPES.map((type) => {
    const extra = (demo: boolean) =>
      scoredTrials
        .filter((r) => r.run.demo === demo)
        .flatMap((r) => r.extraFaults)
        .filter((f) => f.type === type).length
    return {
      type,
      extraReal: extra(false),
      extraDemo: extra(true),
      reopened: scoredTrials.flatMap((r) => r.reopened).filter((f) => f.type === type).length,
    }
  })

  // ---- false alarms (quiet runs)
  const quietRuns = runs.filter((r) => r.outcome === 'quiet')
  const quietRow = (scenario: (typeof QUIET_SCENARIOS)[number] | 'all') => {
    const mine = quietRuns.filter((r) => scenario === 'all' || r.run.quietScenario === scenario)
    const hours =
      mine.reduce((sum, r) => sum + (t(r.run.endedAt ?? r.run.startedAt) - t(r.run.startedAt)), 0) /
      HOUR_MS
    const alarms = mine.flatMap((r) => r.falseAlarms)
    const count = alarms.filter((f) => f.type !== 'offline').length
    return {
      scenario,
      runs: mine.length,
      hours,
      count,
      perHour: hours > 0 ? count / hours : null,
      upperBound: count === 0 && hours > 0 ? 3 / hours : null,
      offline: alarms.filter((f) => f.type === 'offline').length,
    }
  }
  const quiet = [
    ...QUIET_SCENARIOS.filter((s) => quietRuns.some((r) => r.run.quietScenario === s)).map(
      quietRow,
    ),
    quietRow('all'),
  ]
  const quietAlarms = quietRuns.flatMap((r) =>
    r.falseAlarms.map((fault) => ({
      runId: r.run.id,
      scenario: r.run.quietScenario ?? 'room_light',
      fault,
    })),
  )

  // ---- timing
  const phonesOf = (type: FaultType, demo: boolean) =>
    withMatch
      .filter((r) => r.run.expectedType === type && r.run.demo === demo)
      .flatMap((r) => r.phones)
  const alertTimes = typeModes.flatMap(({ type, demo }) =>
    PUSH_PLATFORMS.filter((platform) =>
      phonesOf(type, demo).some((p) => p.platform === platform),
    ).map((platform) => ({
      type,
      demo,
      platform,
      alert: stats(
        phonesOf(type, demo)
          .filter((p) => p.platform === platform)
          .map((p) => p.alertMs),
      ),
    })),
  )
  const stages = typeModes.map(({ type, demo }) => {
    const matched = withMatch.filter((r) => r.run.expectedType === type && r.run.demo === demo)
    const phones = phonesOf(type, demo).filter(headline)
    return {
      type,
      demo,
      stimulusToDetection: stats(matched.map((r) => r.stimulusToDetectionMs)),
      upload: stats(matched.map((r) => r.uploadMs)),
      serverToPush: stats(phones.map((p) => p.started.serverToPushMs)),
      delivery: stats(phones.map((p) => p.started.deliveryMs)),
      alert: stats(phones.map((p) => p.alertMs)),
    }
  })
  const negativeValues = stages.reduce(
    (sum, s) =>
      sum +
      s.stimulusToDetection.negative +
      s.upload.negative +
      s.serverToPush.negative +
      s.delivery.negative +
      s.alert.negative,
    0,
  )

  // ---- clearing and handover
  const realMatched = withMatch.filter((r) => r.run.demo === false)
  const clearing = FAULT_TYPES.filter((type) =>
    realMatched.some((r) => r.run.expectedType === type),
  ).map((type) => {
    const mine = realMatched.filter((r) => r.run.expectedType === type)
    const count = (c: ScoredRunDto['clearing']) => mine.filter((r) => r.clearing === c).length
    return {
      type,
      cleared: count('cleared'),
      clearedBeforeRestore: count('cleared_before_restore'),
      notCleared: count('not_cleared'),
      notRestored: count('not_restored'),
      clearTime: stats(mine.map((r) => r.clearMs)),
    }
  })
  const demoMatched = withMatch.filter((r) => r.run.demo === true)
  const handover = FAULT_TYPES.filter((type) =>
    demoMatched.some((r) => r.run.expectedType === type),
  ).map((type) => ({
    type,
    handover: stats(
      demoMatched.filter((r) => r.run.expectedType === type).map((r) => r.handoverMs),
    ),
  }))

  // ---- delivery per platform, over every fault opened inside an included session
  const sessionFaultIds = new Set(included.flatMap((d) => insideSession(d, now).map((f) => f.id)))
  const allSends = included.flatMap((d) => d.sends).filter((s) => sessionFaultIds.has(s.faultId))
  const allReceipts = included
    .flatMap((d) => d.receipts)
    .filter((r) => sessionFaultIds.has(r.faultId))
  const platforms = PUSH_PLATFORMS.map((platform: PushPlatform) => {
    const accepted = allSends.filter((s) => s.platform === platform && s.accepted)
    const receipts = allReceipts.filter((r) => r.platform === platform).length
    return {
      platform,
      acceptedSends: accepted.length,
      receipts,
      coverage: accepted.length === 0 ? null : receipts / accepted.length,
      retried: accepted.filter((s) => s.attempt === 2).length,
      backToNormal: stats(
        withMatch
          .flatMap((r) => r.phones)
          .filter((p) => p.platform === platform)
          .map((p) => p.backToNormalMs),
      ),
    }
  })

  const faultById = new Map(included.flatMap((d) => d.faults).map((f) => [f.id, f]))
  const runByMatch = new Map(withMatch.map((r) => [r.match?.id ?? 0, r.run.id]))
  const receipts = allReceipts.toSorted(byId).flatMap((receipt) => {
    const fault = faultById.get(receipt.faultId)
    if (fault === undefined) return []
    const send =
      allSends.find(
        (s) =>
          s.faultId === receipt.faultId &&
          s.subscriptionId === receipt.subscriptionId &&
          s.event === receipt.event &&
          s.accepted,
      ) ?? null
    const from = receipt.event === 'started' ? fault.openedAt : fault.clearedAt
    return [
      {
        receipt,
        faultType: fault.type,
        faultDemo: fault.demo,
        runId: runByMatch.get(fault.id) ?? null,
        send,
        serverToPushMs: send === null || from === null ? null : t(send.sentAt) - t(from),
        deliveryMs: send === null ? null : t(receipt.receivedAt) - t(send.sentAt),
        alertMs: receipt.event === 'started' ? t(receipt.receivedAt) - t(fault.detectedAt) : null,
      },
    ]
  })

  const progress = typeModes.map(({ type, demo }) => ({
    type,
    demo,
    done: trialsOf(type, demo).length,
    target: planTarget(type, demo),
  }))

  const first = sessions[0]
  return {
    sessions,
    limitsDiffer: first !== undefined && sessions.some((s) => !sameLimits(s.limits, first.limits)),
    runs,
    detection,
    confusion,
    extras,
    quiet,
    quietAlarms,
    alertTimes,
    stages,
    negativeValues,
    clearing,
    handover,
    platforms,
    receipts,
    progress,
    excludedSessions: allSessions.filter((s) => s.excluded).toSorted(byId),
    invalidRuns: runs.filter((r) => r.outcome === 'invalid').map((r) => r.run),
    abortedRuns: runs.filter((r) => r.outcome === 'aborted').map((r) => r.run),
    betweenRunFaults: included.flatMap((d) => betweenRuns(d, now)).toSorted(byId),
  }
}
