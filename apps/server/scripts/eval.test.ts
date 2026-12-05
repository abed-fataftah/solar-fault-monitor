import type { ProgressRow, ScoredRunDto } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { changeLines, conflictText, outcomeLine, pickType, suggestType } from './eval.ts'

const row = (
  type: ProgressRow['type'],
  demo: boolean,
  done: number,
  target: number,
): ProgressRow => ({ type, demo, done, target })

const scored = (over: Partial<ScoredRunDto> = {}): ScoredRunDto => ({
  run: {
    id: 7,
    sessionId: 1,
    kind: 'trial',
    expectedType: 'shading',
    demo: false,
    method: 'sheet',
    chainFrom: null,
    quietScenario: null,
    windowS: 60,
    clearWindowS: 60,
    startedAt: '2026-12-05T10:00:00.000Z',
    restoredAt: null,
    endedAt: '2026-12-05T10:02:00.000Z',
    aborted: false,
    invalid: false,
    invalidReason: null,
    note: null,
  },
  outcome: 'detected',
  early: false,
  match: null,
  misclassifiedAs: null,
  candidates: [],
  extraFaults: [],
  reopened: [],
  falseAlarms: [],
  clearing: 'cleared',
  clearMs: 21_000,
  handoverMs: null,
  stimulusToDetectionMs: null,
  uploadMs: null,
  phones: [],
  sends: [],
  receipts: [],
  ...over,
})

describe('runner helpers (AC-12)', () => {
  it('suggests the type furthest from its target, ties by type order', () => {
    const progress = [
      row('overheat', false, 4, 10),
      row('shading', false, 2, 10),
      row('panel_cut', false, 2, 10),
      row('overheat', true, 0, 5),
    ]
    expect(suggestType(progress, false)).toBe('panel_cut')
    expect(suggestType([row('overheat', false, 10, 10)], false)).toBeNull()
  })

  it('reads a menu answer as a number, a name or the suggestion', () => {
    const types = ['overheat', 'low_output', 'panel_cut', 'shading', 'offline'] as const
    expect(pickType('', types, 'shading')).toBe('shading')
    expect(pickType('2', types, null)).toBe('low_output')
    expect(pickType('offline', types, null)).toBe('offline')
    expect(pickType('9', types, null)).toBeNull()
  })

  it('explains each refusal in plain words', () => {
    expect(conflictText('fault_open', [3, 4])).toContain('#3, #4')
    expect(conflictText('dark')).toContain('night')
    expect(conflictText('chain_broken')).toContain('fresh cycle')
  })

  it('prints one outcome line', () => {
    expect(outcomeLine(scored())).toBe('run 7 shading real: detected · cleared in 21.0 s')
  })

  it('prints only what changed between two polls', () => {
    const send = {
      id: 1,
      faultId: 2,
      subscriptionId: 3,
      platform: 'ios' as const,
      event: 'started' as const,
      attempt: 1,
      sentAt: '2026-12-05T10:00:05.000Z',
      statusCode: 201,
      accepted: true,
    }
    expect(changeLines(scored(), scored({ sends: [send] }))).toEqual([
      '  push started → ios #3: accepted',
    ])
    expect(changeLines(scored({ sends: [send] }), scored({ sends: [send] }))).toEqual([])
  })
})
