import type { EvalRunDto, EvalSessionDto, FaultDto } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { buildReport } from '../src/eval/report.ts'
import { renderReceiptsCsv, renderResults, renderRunsCsv, sec, sessionArgs } from './eval-report.ts'

const T0 = Date.parse('2026-12-05T10:00:00.000Z')
const at = (s: number): string => new Date(T0 + s * 1000).toISOString()

const session: EvalSessionDto = {
  id: 1,
  label: 'desk, sunny',
  note: null,
  startedAt: at(0),
  endedAt: at(3600),
  limits: { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 },
  offlineAfterS: 30,
  excluded: false,
  excludeReason: null,
}
const run: EvalRunDto = {
  id: 2,
  sessionId: 1,
  kind: 'trial',
  expectedType: 'overheat',
  demo: false,
  method: 'hair dryer, "close"',
  chainFrom: null,
  quietScenario: null,
  windowS: 180,
  clearWindowS: 180,
  startedAt: at(10),
  restoredAt: at(100),
  endedAt: at(200),
  aborted: false,
  invalid: false,
  invalidReason: null,
  note: null,
}
const fault: FaultDto = {
  id: 3,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 51,
  limitValue: 50,
  worstValue: 58,
  detectedAt: at(40),
  openedAt: at(42),
  pushSentAt: at(43),
  clearedAt: at(130),
}
const report = buildReport({
  included: [
    {
      session,
      runs: [run],
      faults: [fault],
      sends: [
        {
          id: 4,
          faultId: 3,
          subscriptionId: 9,
          platform: 'ios',
          event: 'started',
          attempt: 1,
          sentAt: at(43),
          statusCode: 201,
          accepted: true,
        },
      ],
      receipts: [
        {
          id: 5,
          faultId: 3,
          subscriptionId: 9,
          event: 'started',
          platform: 'ios',
          receivedAt: at(44.5),
        },
      ],
    },
  ],
  allSessions: [session],
  now: new Date(T0 + 1e7),
})

const withoutStamp = (text: string) =>
  text
    .split('\n')
    .filter((l) => !l.startsWith('_Generated at'))
    .join('\n')

describe('eval:report renderers (AC-13)', () => {
  it('gives byte identical files for the same data, apart from the generated at line', () => {
    const a = renderResults(report, '2026-12-06T08:00:00.000Z')
    const b = renderResults(report, '2026-12-07T09:30:00.000Z')
    expect(a).not.toBe(b)
    expect(withoutStamp(a)).toBe(withoutStamp(b))
    expect(renderRunsCsv(report)).toBe(renderRunsCsv(report))
  })

  it('shows seconds to 1 decimal and the detection rate with its interval', () => {
    const md = renderResults(report, 'now')
    expect(md).toContain('| overheat | 1 | 1 (0) | 0 | 0 | 0 | 0 | 100.0% (20.7% to 100.0%) |')
    expect(md).toContain('| overheat | real | ios | 1 | 4.5 s | 4.5 s | 4.5 s | 4.5 s |')
    expect(sec(1234)).toBe('1.2 s')
  })

  it('writes one CSV row per run and per receipt, quoting text with commas and quotes', () => {
    const runs = renderRunsCsv(report).trim().split('\n')
    expect(runs).toHaveLength(2)
    expect(runs[1]).toContain('"hair dryer, ""close"""')
    expect(runs[1]).toContain(',detected,')
    const receipts = renderReceiptsCsv(report).trim().split('\n')
    expect(receipts).toHaveLength(2)
    expect(receipts[1]).toBe(
      `5,3,overheat,false,2,9,ios,started,${T0 + 44_500},4,1,${T0 + 43_000},201,1000,1500,4500`,
    )
  })

  it('reads --session arguments', () => {
    expect(sessionArgs(['--session', '3', '--session=4'])).toEqual([3, 4])
    expect(sessionArgs([])).toEqual([])
  })
})
