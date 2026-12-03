import { describe, expect, it } from 'vitest'
import { planOffline, type OfflineInput } from './offline.ts'

const at = (s: number): Date => new Date(Date.UTC(2026, 11, 3, 10, 0, s))

const input = (over: Partial<OfflineInput> = {}): OfflineInput => ({
  now: at(50),
  bootAt: at(0),
  offlineAfterS: 30,
  lastSeenAt: at(10),
  lastDemo: false,
  offlineOpen: false,
  ...over,
})

describe('planOffline (spec 0002, spec 0006 AC-3, AC-5)', () => {
  it('opens offline past the limit with the values spec 0002 names', () => {
    expect(planOffline(input({ lastDemo: true }))).toEqual({
      type: 'offline',
      demo: true,
      triggerValue: 40,
      limitValue: 30,
      worstValue: 40,
      detectedAt: at(40),
      openedAt: at(50),
      openReadingId: null,
    })
  })

  it('waits while the silence is at or under the limit', () => {
    expect(planOffline(input({ lastSeenAt: at(20) }))).toBeNull()
  })

  it('never opens before any reading', () => {
    expect(planOffline(input({ lastSeenAt: null }))).toBeNull()
  })

  it('never opens a second offline fault', () => {
    expect(planOffline(input({ offlineOpen: true }))).toBeNull()
  })

  it('AC-5: waits one full window after boot, then may open', () => {
    expect(planOffline(input({ bootAt: at(25) }))).toBeNull()
    expect(planOffline(input({ bootAt: at(20) }))).not.toBeNull()
  })
})
