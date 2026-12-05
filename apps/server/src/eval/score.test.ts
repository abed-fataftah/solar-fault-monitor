import type { EvalRunDto, FaultDto, FaultType, PushReceiptDto, PushSendDto } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { scoreRun, type ScoreInput } from './score.ts'

const T0 = Date.parse('2026-12-05T10:00:00.000Z')
/** Seconds after T0 as ISO. */
const at = (s: number): string => new Date(T0 + s * 1000).toISOString()

const trial = (over: Partial<EvalRunDto> = {}): EvalRunDto => ({
  id: 10,
  sessionId: 1,
  kind: 'trial',
  expectedType: 'overheat',
  demo: false,
  method: 'hair dryer on the LM35',
  chainFrom: null,
  quietScenario: null,
  windowS: 180,
  clearWindowS: 180,
  startedAt: at(0),
  restoredAt: at(100),
  endedAt: at(300),
  aborted: false,
  invalid: false,
  invalidReason: null,
  note: null,
  ...over,
})

const fault = (
  id: number,
  type: FaultType,
  opened: number,
  over: Partial<FaultDto> = {},
): FaultDto => ({
  id,
  type,
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 1,
  limitValue: 1,
  worstValue: 1,
  detectedAt: at(opened - 2),
  openedAt: at(opened),
  pushSentAt: null,
  clearedAt: null,
  ...over,
})

const score = (over: Partial<ScoreInput> & { run: EvalRunDto }) =>
  scoreRun({
    sessionRuns: [over.run],
    faults: [],
    sends: [],
    receipts: [],
    now: new Date(T0 + 1e6),
    ...over,
  })

describe('detection (AC-6)', () => {
  it('detects the first fault of the expected type and mode in the window', () => {
    const scored = score({
      run: trial(),
      faults: [fault(1, 'overheat', 40, { clearedAt: at(130) })],
    })
    expect(scored.outcome).toBe('detected')
    expect(scored.early).toBe(false)
    expect(scored.match?.id).toBe(1)
  })

  it('flags early when the match opened inside the 3 s grace', () => {
    const scored = score({ run: trial(), faults: [fault(1, 'overheat', -2)] })
    expect(scored).toMatchObject({ outcome: 'detected', early: true })
    expect(score({ run: trial(), faults: [fault(1, 'overheat', -4)] }).outcome).toBe('missed')
  })

  it('scores late when the match opens after the window but before the end', () => {
    const scored = score({ run: trial({ windowS: 60 }), faults: [fault(1, 'overheat', 90)] })
    expect(scored.outcome).toBe('late')
    expect(scored.match?.id).toBe(1)
  })

  it('scores wrong mode when only the other demo flag opened', () => {
    const scored = score({ run: trial(), faults: [fault(1, 'overheat', 20, { demo: true })] })
    expect(scored.outcome).toBe('wrong_mode')
  })

  it('scores a shading trial with only panel cut as misclassified as panel cut', () => {
    const run = trial({ expectedType: 'shading', windowS: 60, clearWindowS: 60 })
    const scored = score({ run, faults: [fault(1, 'panel_cut', 15)] })
    expect(scored.outcome).toBe('misclassified')
    expect(scored.misclassifiedAs?.type).toBe('panel_cut')
    expect(scored.extraFaults).toEqual([])
  })

  it('with both shading and panel cut: detected plus one extra fault, never a false alarm', () => {
    const run = trial({ expectedType: 'shading', windowS: 60, clearWindowS: 60 })
    const scored = score({ run, faults: [fault(1, 'panel_cut', 10), fault(2, 'shading', 12)] })
    expect(scored.outcome).toBe('detected')
    expect(scored.extraFaults.map((f) => f.id)).toEqual([1])
    expect(scored.falseAlarms).toEqual([])
  })

  it('breaks an opened_at tie by type order, then id', () => {
    const run = trial({ expectedType: 'shading', windowS: 60 })
    const scored = score({ run, faults: [fault(5, 'panel_cut', 10), fault(4, 'low_output', 10)] })
    expect(scored.misclassifiedAs?.id).toBe(4)
  })

  it('counts the same type opening again after the match cleared as reopened, not extra', () => {
    const faults = [fault(1, 'overheat', 30, { clearedAt: at(120) }), fault(2, 'overheat', 200)]
    const scored = score({ run: trial(), faults })
    expect(scored.reopened.map((f) => f.id)).toEqual([2])
    expect(scored.extraFaults).toEqual([])
  })

  it('scores missed when nothing opened', () => {
    expect(score({ run: trial() }).outcome).toBe('missed')
  })

  it('keeps aborted, invalid and open runs out of the outcomes', () => {
    const faults = [fault(1, 'overheat', 30)]
    expect(score({ run: trial({ aborted: true }), faults }).outcome).toBe('aborted')
    expect(score({ run: trial({ invalid: true, invalidReason: 'x' }), faults }).outcome).toBe(
      'invalid',
    )
    const pending = score({ run: trial({ endedAt: null }), faults })
    expect(pending.outcome).toBe('pending')
    // An open run still shows its provisional match, for the runner.
    expect(pending.match?.id).toBe(1)
  })
})

describe('clearing (AC-7)', () => {
  const run = trial({ restoredAt: at(100), clearWindowS: 180 })
  it('clears inside the clear window and times it from the restore', () => {
    const scored = score({ run, faults: [fault(1, 'overheat', 30, { clearedAt: at(160) })] })
    expect(scored).toMatchObject({ clearing: 'cleared', clearMs: 60_000 })
  })
  it('reports cleared before restore, not cleared and not restored', () => {
    expect(score({ run, faults: [fault(1, 'overheat', 30, { clearedAt: at(90) })] }).clearing).toBe(
      'cleared_before_restore',
    )
    expect(
      score({ run, faults: [fault(1, 'overheat', 30, { clearedAt: at(290) })] }).clearing,
    ).toBe('not_cleared')
    expect(score({ run, faults: [fault(1, 'overheat', 30)] }).clearing).toBe('not_cleared')
    expect(
      score({ run: trial({ restoredAt: null }), faults: [fault(1, 'overheat', 30)] }).clearing,
    ).toBe('not_restored')
  })
})

describe('demo chain (AC-5, AC-7, AC-8)', () => {
  const first = trial({
    id: 1,
    demo: true,
    method: 'demo button',
    windowS: 180,
    startedAt: at(0),
    restoredAt: at(12),
    endedAt: at(12),
  })
  const second = trial({
    id: 2,
    demo: true,
    expectedType: 'shading',
    method: 'demo button',
    chainFrom: 1,
    windowS: 60,
    clearWindowS: 60,
    startedAt: at(12),
    restoredAt: at(24),
    endedAt: at(24),
  })
  const faults = [
    fault(1, 'overheat', 2, { demo: true, clearedAt: at(14) }),
    fault(2, 'shading', 14, { demo: true, clearedAt: at(26) }),
  ]
  it('times the handover and never counts the previous step as extra or a misclassification', () => {
    const runs = [first, second]
    const scored = score({ run: second, sessionRuns: runs, faults })
    expect(scored).toMatchObject({ outcome: 'detected', handoverMs: 2000, clearing: null })
    expect(scored.extraFaults).toEqual([])
    const missed = score({ run: second, sessionRuns: runs, faults: [faults[0] as FaultDto] })
    expect(missed.outcome).toBe('missed')
  })
  it('leaves stimulus to detection out for a demo trial', () => {
    expect(
      score({ run: second, sessionRuns: [first, second], faults }).stimulusToDetectionMs,
    ).toBeNull()
  })
})

describe('false alarms (AC-8)', () => {
  it('counts every fault opened during a quiet run', () => {
    const run = trial({
      kind: 'quiet',
      expectedType: null,
      demo: null,
      method: null,
      quietScenario: 'room_light',
      windowS: null,
      clearWindowS: null,
      restoredAt: null,
      endedAt: at(1800),
    })
    const scored = score({
      run,
      faults: [fault(1, 'shading', -1), fault(2, 'shading', 600), fault(3, 'offline', 900)],
    })
    expect(scored.outcome).toBe('quiet')
    expect(scored.falseAlarms.map((f) => f.id)).toEqual([2, 3])
  })
})

describe('per phone timing (AC-11)', () => {
  const send = (id: number, over: Partial<PushSendDto>): PushSendDto => ({
    id,
    faultId: 1,
    subscriptionId: 7,
    platform: 'ios',
    event: 'started',
    attempt: 1,
    sentAt: at(41),
    statusCode: 201,
    accepted: true,
    ...over,
  })
  const receipt = (id: number, over: Partial<PushReceiptDto>): PushReceiptDto => ({
    id,
    faultId: 1,
    subscriptionId: 7,
    event: 'started',
    platform: 'ios',
    receivedAt: at(42),
    ...over,
  })
  const match = fault(1, 'overheat', 40, { detectedAt: at(35), clearedAt: at(130) })

  it('fills every stage and the headline alert time per phone', () => {
    const scored = score({
      run: trial(),
      faults: [match],
      sends: [send(1, {}), send(2, { event: 'cleared', sentAt: at(130.5) })],
      receipts: [receipt(1, {}), receipt(2, { event: 'cleared', receivedAt: at(132) })],
    })
    expect(scored.stimulusToDetectionMs).toBe(35_000)
    expect(scored.uploadMs).toBe(5000)
    expect(scored.phones).toHaveLength(1)
    expect(scored.phones[0]).toMatchObject({
      subscriptionId: 7,
      platform: 'ios',
      alertMs: 7000,
      backToNormalMs: 1500,
      started: { serverToPushMs: 1000, deliveryMs: 1000, retried: false, attempts: 1 },
    })
  })

  it('times delivery from the accepted retry and flags it', () => {
    const scored = score({
      run: trial(),
      faults: [match],
      sends: [
        send(1, { accepted: false, statusCode: 503, platform: 'android', subscriptionId: 8 }),
        send(2, { attempt: 2, sentAt: at(46), platform: 'android', subscriptionId: 8 }),
      ],
      receipts: [receipt(1, { subscriptionId: 8, platform: 'android', receivedAt: at(47) })],
    })
    expect(scored.phones[0]?.started).toMatchObject({
      retried: true,
      deliveryMs: 1000,
      attempts: 2,
    })
  })

  it('leaves a stage with a missing end out, never zero, and keeps a negative value', () => {
    const noReceipt = score({ run: trial(), faults: [match], sends: [send(1, {})] })
    expect(noReceipt.phones[0]).toMatchObject({ alertMs: null, started: { deliveryMs: null } })
    const skewed = score({
      run: trial(),
      faults: [match],
      sends: [send(1, { sentAt: at(39) })],
    })
    expect(skewed.phones[0]?.started.serverToPushMs).toBe(-1000)
  })
})
