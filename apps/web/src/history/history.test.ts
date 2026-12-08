import type { FaultDto, FaultPage } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { formatShortDate } from '@/ui/format'
import { dayLabel, flattenPages, groupByDay, historyMeta } from './history-model'
import { readShowDemo, writeShowDemo, faultsQueryKey, faultsPath } from './history-query'

/** Device local time, so the tests hold in any time zone. */
const local = (y: number, m: number, d: number, h = 12, min = 0): string =>
  new Date(y, m - 1, d, h, min).toISOString()

const fault = (id: number, openedAt: string, clearedAt: string | null = null): FaultDto => ({
  id,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 52,
  limitValue: 50,
  worstValue: 55,
  detectedAt: openedAt,
  openedAt,
  pushSentAt: null,
  clearedAt,
})

describe('flattenPages (AC-7)', () => {
  it('keeps page order and drops a repeated id', () => {
    const pages: FaultPage[] = [
      { items: [fault(5, local(2026, 12, 4)), fault(4, local(2026, 12, 4))], nextCursor: 4 },
      { items: [fault(4, local(2026, 12, 4)), fault(3, local(2026, 12, 3))], nextCursor: null },
    ]
    expect(flattenPages(pages).map((f) => f.id)).toEqual([5, 4, 3])
  })
})

describe('groupByDay (AC-4)', () => {
  it('groups neighbouring faults by local day, across midnight', () => {
    const groups = groupByDay([
      fault(4, local(2026, 12, 4, 0, 5)),
      fault(3, local(2026, 12, 3, 23, 55)),
      fault(2, local(2026, 12, 3, 8)),
      fault(1, local(2026, 12, 1)),
    ])
    expect(groups.map((g) => g.faults.map((f) => f.id))).toEqual([[4], [3, 2], [1]])
  })

  it('returns no group for no faults', () => {
    expect(groupByDay([])).toEqual([])
  })
})

describe('dayLabel (AC-4)', () => {
  const now = new Date(2026, 11, 4, 0, 10)

  it('reads Today, Yesterday, then the date', () => {
    expect(dayLabel(local(2026, 12, 4, 0, 1), now, 'en')).toEqual({ kind: 'today' })
    expect(dayLabel(local(2026, 12, 3, 23, 59), now, 'en')).toEqual({ kind: 'yesterday' })
    expect(dayLabel(local(2026, 12, 2), now, 'en')).toEqual({ kind: 'date', text: '2 Dec 2026' })
  })

  it('finds yesterday across a month and a year boundary', () => {
    expect(dayLabel(local(2026, 12, 31), new Date(2027, 0, 1, 9), 'en')).toEqual({
      kind: 'yesterday',
    })
  })

  it('moves back one calendar day, not 24 hours, across a daylight saving change', () => {
    // 30 Mar 2026 00:30 is less than 24 h after 29 Mar 00:30 where clocks jump.
    const afterChange = new Date(2026, 2, 30, 0, 30)
    expect(dayLabel(local(2026, 3, 29, 0, 30), afterChange, 'en')).toEqual({ kind: 'yesterday' })
  })

  it('writes the date with Western digits in Arabic', () => {
    const label = dayLabel(local(2026, 12, 2), now, 'ar')
    expect(label.kind).toBe('date')
    expect(label.kind === 'date' && /2026/.test(label.text)).toBe(true)
  })
})

describe('historyMeta (AC-3)', () => {
  it('reads an open fault as ongoing', () => {
    expect(historyMeta(fault(1, local(2026, 12, 4, 14, 2)), 'en')).toEqual({
      started: '14:02',
      end: { kind: 'ongoing' },
    })
  })

  it('gives the clear time and the duration on the same day', () => {
    expect(
      historyMeta(fault(1, local(2026, 12, 4, 14, 2), local(2026, 12, 4, 14, 7)), 'en'),
    ).toEqual({
      started: '14:02',
      end: { kind: 'cleared', time: '14:07', lastedMs: 5 * 60_000 },
    })
  })

  it('adds the date to a clear on a later day, and the year only when it changes', () => {
    const nextDay = historyMeta(
      fault(1, local(2026, 12, 2, 23, 50), local(2026, 12, 3, 0, 14)),
      'en',
    )
    expect(nextDay.end).toMatchObject({ time: '3 Dec 00:14' })
    const nextYear = historyMeta(
      fault(1, local(2026, 12, 31, 23, 50), local(2027, 1, 1, 0, 14)),
      'en',
    )
    expect(nextYear.end).toMatchObject({ time: '1 Jan 2027 00:14' })
  })
})

describe('formatShortDate', () => {
  it('reads 2 Dec 2026 in English, with or without the year', () => {
    expect(formatShortDate(local(2026, 12, 2), 'en', true)).toBe('2 Dec 2026')
    expect(formatShortDate(local(2026, 12, 2), 'en', false)).toBe('2 Dec')
  })
})

const storage = (value: string | null, throws = false) => ({
  getItem: () => {
    if (throws) throw new Error('blocked')
    return value
  },
  setItem: () => {
    if (throws) throw new Error('blocked')
  },
})

describe('demo switch storage (AC-6)', () => {
  it('is on unless "false" was saved', () => {
    expect(readShowDemo(storage(null))).toBe(true)
    expect(readShowDemo(storage('true'))).toBe(true)
    expect(readShowDemo(storage('garbage'))).toBe(true)
    expect(readShowDemo(storage('false'))).toBe(false)
  })

  it('treats unreadable or unwritable storage as on, without throwing', () => {
    expect(readShowDemo(storage('false', true))).toBe(true)
    expect(() => writeShowDemo(false, storage(null, true))).not.toThrow()
  })

  it('puts the server param in the key and the path, not the switch', () => {
    expect(faultsQueryKey(true)).toEqual(['faults', { demo: undefined }])
    expect(faultsQueryKey(false)).toEqual(['faults', { demo: false }])
    expect(faultsPath(true, undefined)).toBe('/api/faults')
    expect(faultsPath(false, 46)).toBe('/api/faults?cursor=46&demo=false')
  })
})
