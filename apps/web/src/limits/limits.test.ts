import type { BoardStatus, LimitsView, LiveSnapshot, SseEvent } from '@solar/shared'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LIVE_QUERY_KEY, cameOnline, handleLiveEvent } from '@/live/use-live'
import { STREAM_EVENT_NAMES } from '@/live/live-stream'
import { ADMIN_KEY_STORAGE_KEY, forgetAdminKey, readAdminKey, saveAdminKey } from './admin-key'
import {
  DEFAULT_VALUES,
  canStep,
  checkForm,
  clearText,
  defaultEdits,
  fieldsFromIssues,
  fieldText,
  isDirty,
  limitBadges,
  parseLimit,
  startValues,
  stepLimit,
  validateLimit,
  type LimitValues,
} from './limits-model'
import { LIMITS_QUERY_KEY } from './use-limits'

const view = (over: Partial<LimitsView> = {}): LimitsView => ({
  set: { ot: 35, lo: 2.5, sh: 30 },
  offlineAfterS: 30,
  updatedAt: '2026-12-05T10:00:00.000Z',
  ...over,
})

const board = (over: Partial<BoardStatus> = {}): BoardStatus => ({
  online: true,
  lastSeenAt: '2026-12-05T10:00:00.000Z',
  dark: false,
  demo: false,
  limits: { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 },
  ...over,
})

const snapshot = (online: boolean): LiveSnapshot => ({
  board: board({ online }),
  reading: null,
  openFaults: [],
})

const at = (iso: string) => new Date(iso)

const throwing = () => {
  throw new Error('blocked')
}

const START: LimitValues = { ot: 35, lo: 2.5, sh: 30, offlineAfterS: 30 }

describe('startValues (spec 0014, AC-10)', () => {
  it('starts from the limits set in the app', () => {
    expect(startValues(view(), board().limits)).toEqual(START)
  })

  it('falls back to what the board reports, then to the board defaults, per key', () => {
    expect(startValues(view({ set: null, offlineAfterS: 45 }), { ot: 48, lo: 3 })).toEqual({
      ot: 48,
      lo: 3,
      sh: 30,
      offlineAfterS: 45,
    })
    expect(startValues(view({ set: null }), null)).toEqual({ ...DEFAULT_VALUES, offlineAfterS: 30 })
  })
})

describe('parseLimit and validateLimit', () => {
  it('reads Western and Arabic digits, and the Arabic decimal mark', () => {
    expect(parseLimit(' 45.5 ')).toBe(45.5)
    expect(parseLimit('٤٥٫٥')).toBe(45.5)
    expect(parseLimit('2,55')).toBe(2.55)
    expect(parseLimit('abc')).toBeNull()
    expect(parseLimit('1e2')).toBeNull()
  })

  it('gives each error kind at the edges, like LimitsPutSchema', () => {
    expect(validateLimit('ot', '')).toEqual({ kind: 'required' })
    expect(validateLimit('ot', 'hot')).toEqual({ kind: 'notNumber' })
    expect(validateLimit('ot', '29.5')).toEqual({ kind: 'range', min: 30, max: 80 })
    expect(validateLimit('ot', '80')).toBeNull()
    expect(validateLimit('lo', '2.53')).toEqual({ kind: 'step', step: 0.05 })
    expect(validateLimit('lo', '2.55')).toBeNull()
    expect(validateLimit('sh', '56')).toEqual({ kind: 'range', min: 15, max: 54 })
    expect(validateLimit('offlineAfterS', '5')).toEqual({ kind: 'range', min: 10, max: 600 })
    expect(validateLimit('offlineAfterS', '15.5')).toEqual({ kind: 'step', step: 1 })
  })
})

describe('stepLimit and canStep (spec 0014, AC-10)', () => {
  it('moves one step, with no float drift', () => {
    expect(stepLimit('lo', 2.5, 1)).toBe(2.55)
    expect(stepLimit('lo', 2.55, -1)).toBe(2.5)
    expect(stepLimit('ot', 45, 1)).toBe(45.5)
    expect(stepLimit('offlineAfterS', 30, -1)).toBe(29)
  })

  it('snaps an off step value to the next step on that side', () => {
    expect(stepLimit('lo', 2.53, 1)).toBe(2.55)
    expect(stepLimit('lo', 2.53, -1)).toBe(2.5)
  })

  it('stops at the range ends', () => {
    expect(stepLimit('ot', 80, 1)).toBe(80)
    expect(stepLimit('sh', 15, -1)).toBe(15)
    expect(stepLimit('sh', 99, -1)).toBe(54)
    expect(canStep('ot', '80', 1)).toBe(false)
    expect(canStep('ot', '80', -1)).toBe(true)
    expect(canStep('sh', '15', -1)).toBe(false)
    expect(canStep('sh', 'x', 1)).toBe(false)
  })
})

describe('the form', () => {
  it('is dirty only when an edit differs from its starting value', () => {
    expect(isDirty({}, START)).toBe(false)
    expect(isDirty({ ot: '35.0' }, START)).toBe(false)
    expect(isDirty({ ot: '36' }, START)).toBe(true)
    expect(isDirty({ lo: '' }, START)).toBe(true)
  })

  it('shows your edit, else the starting value with its decimals', () => {
    expect(fieldText('lo', {}, START)).toBe('2.50')
    expect(fieldText('ot', {}, START)).toBe('35.0')
    expect(fieldText('ot', { ot: '4' }, START)).toBe('4')
  })

  it('checks every field and sends rounded numbers', () => {
    expect(checkForm({ ot: '40', lo: '2.55' }, START)).toEqual({
      ok: true,
      values: { ot: 40, lo: 2.55, sh: 30, offlineAfterS: 30 },
    })
    const bad = checkForm({ ot: '95', offlineAfterS: '5' }, START)
    expect(bad.ok).toBe(false)
    expect(bad.ok ? [] : Object.keys(bad.errors)).toEqual(['ot', 'offlineAfterS'])
  })

  it('fills the board defaults', () => {
    expect(checkForm(defaultEdits(), START)).toEqual({
      ok: true,
      values: { ot: 50, lo: 2.5, sh: 30, offlineAfterS: 30 },
    })
  })

  it('prints the clear point, only for a valid value', () => {
    expect(clearText('ot', '50')).toBe('46.0')
    expect(clearText('lo', '2.5')).toBe('3.00')
    expect(clearText('sh', '30')).toBe('35')
    expect(clearText('sh', '99')).toBeNull()
  })

  it('maps 422 issues to their fields', () => {
    expect(fieldsFromIssues([{ path: ['lo'] }, { path: [] }, { path: ['offlineAfterS'] }])).toEqual(
      ['lo', 'offlineAfterS'],
    )
  })
})

describe('limitBadges (spec 0014, AC-11)', () => {
  const loaded = at('2026-12-05T09:00:00.000Z')

  it('applied for a confirmed key, waiting for one the board still differs on', () => {
    expect(limitBadges(view(), board(), loaded, at('2026-12-05T10:00:30.000Z'))).toEqual({
      ot: 'waiting',
      lo: 'applied',
      sh: 'applied',
    })
  })

  it('all applied while nothing is set from the app', () => {
    expect(limitBadges(view({ set: null }), board({ limits: null }), loaded, loaded)).toEqual({
      ot: 'applied',
      lo: 'applied',
      sh: 'applied',
    })
  })

  it('offline while the board is offline; not taken after 2 minutes online', () => {
    expect(
      limitBadges(view(), board({ online: false }), loaded, at('2026-12-05T10:30:00.000Z')).ot,
    ).toBe('offline')
    expect(limitBadges(view(), board(), loaded, at('2026-12-05T10:02:00.000Z')).ot).toBe('waiting')
    expect(limitBadges(view(), board(), loaded, at('2026-12-05T10:02:00.001Z')).ot).toBe(
      'not_taken',
    )
  })

  it('a board that came online after the save gets its own 2 minutes', () => {
    const back = at('2026-12-05T10:05:00.000Z')
    expect(limitBadges(view(), board(), back, at('2026-12-05T10:06:00.000Z')).ot).toBe('waiting')
  })

  it('a board with no report counts as differing', () => {
    expect(
      limitBadges(view(), board({ limits: null }), loaded, at('2026-12-05T10:00:10.000Z')),
    ).toEqual({
      ot: 'waiting',
      lo: 'waiting',
      sh: 'waiting',
    })
  })
})

describe('the stream (spec 0014, AC-13)', () => {
  it('listens for the limits event', () => {
    expect(STREAM_EVENT_NAMES).toContain('limits')
  })

  it('writes a limits event into the limits query, even before the snapshot loads', () => {
    const client = new QueryClient()
    const event: SseEvent = { event: 'limits', data: view({ offlineAfterS: 15 }) }
    handleLiveEvent(client, event, () => undefined)
    expect(client.getQueryData(LIMITS_QUERY_KEY)).toEqual(view({ offlineAfterS: 15 }))
    expect(client.getQueryData(LIVE_QUERY_KEY)).toBeUndefined()
  })

  it('sees the board come online only on a false to true board event', () => {
    const up: SseEvent = { event: 'board', data: board({ online: true }) }
    expect(cameOnline(snapshot(false), up)).toBe(true)
    expect(cameOnline(snapshot(true), up)).toBe(false)
    expect(cameOnline(undefined, up)).toBe(false)
    expect(cameOnline(snapshot(false), { event: 'board', data: board({ online: false }) })).toBe(
      false,
    )
  })
})

describe('the admin key (spec 0014, AC-12)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is saved, read back and forgotten', () => {
    const items = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    })
    expect(readAdminKey()).toBeNull()
    saveAdminKey('k'.repeat(32))
    expect(items.get(ADMIN_KEY_STORAGE_KEY)).toBe('k'.repeat(32))
    expect(readAdminKey()).toBe('k'.repeat(32))
    forgetAdminKey()
    expect(readAdminKey()).toBeNull()
  })

  it('never throws when storage does', () => {
    vi.stubGlobal('localStorage', { getItem: throwing, setItem: throwing, removeItem: throwing })
    expect(readAdminKey()).toBeNull()
    expect(() => saveAdminKey('key')).not.toThrow()
    expect(() => forgetAdminKey()).not.toThrow()
  })
})
