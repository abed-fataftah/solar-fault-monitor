import type { BoardStatus, FaultDto, LiveSnapshot, ReadingDto } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { applyLiveEvent, liveView, nextLink, secondsSince, sortFaults } from './live-model'

const reading = (over: Partial<ReadingDto> = {}): ReadingDto => ({
  id: 10,
  receivedAt: '2026-12-03T10:00:00.000Z',
  voltageV: 12.41,
  currentA: 0.832,
  wattageW: 10.33,
  tempC: 31.5,
  lightPct: 78,
  dustPct: 12,
  dark: false,
  demo: false,
  faultTypes: [],
  ...over,
})

const fault = (over: Partial<FaultDto> = {}): FaultDto => ({
  id: 1,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 52,
  limitValue: 50,
  worstValue: 52,
  detectedAt: '2026-12-03T10:00:00.000Z',
  openedAt: '2026-12-03T10:00:01.000Z',
  pushSentAt: null,
  clearedAt: null,
  ...over,
})

const board = (over: Partial<BoardStatus> = {}): BoardStatus => ({
  online: true,
  lastSeenAt: '2026-12-03T10:00:00.000Z',
  dark: false,
  demo: false,
  limits: null,
  ...over,
})

const snap = (over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({
  board: board(),
  reading: reading(),
  openFaults: [],
  ...over,
})

describe('applyLiveEvent (AC-1, AC-4)', () => {
  it('takes a newer reading and moves lastSeenAt', () => {
    const next = applyLiveEvent(snap(), {
      event: 'reading',
      data: reading({ id: 11, tempC: 40, receivedAt: '2026-12-03T10:00:05.000Z' }),
    })
    expect(next.reading?.tempC).toBe(40)
    expect(next.board.lastSeenAt).toBe('2026-12-03T10:00:05.000Z')
  })

  it('ignores an older reading that arrives after a refetch', () => {
    const before = snap()
    expect(applyLiveEvent(before, { event: 'reading', data: reading({ id: 9 }) })).toBe(before)
  })

  it('adds an opened fault and removes a cleared one', () => {
    const opened = applyLiveEvent(snap(), { event: 'fault', data: fault() })
    expect(opened.openFaults.map((f) => f.id)).toEqual([1])
    const cleared = applyLiveEvent(opened, {
      event: 'fault',
      data: fault({ clearedAt: '2026-12-03T10:01:00.000Z' }),
    })
    expect(cleared.openFaults).toEqual([])
  })

  it('leaves the snapshot untouched on a ping', () => {
    const before = snap()
    expect(applyLiveEvent(before, { event: 'ping', data: {} })).toBe(before)
  })

  it('replaces the board', () => {
    const next = applyLiveEvent(snap(), { event: 'board', data: board({ online: false }) })
    expect(next.board.online).toBe(false)
  })
})

describe('liveView', () => {
  it('shows connecting and skeleton tiles before the first snapshot', () => {
    const view = liveView(undefined, 'connecting')
    expect(view.main).toEqual({ kind: 'connecting' })
    expect(view.status).toEqual({ kind: 'loading' })
    expect(view.tiles.map((t) => t.state)).toEqual(Array(5).fill('loading'))
  })

  it('waits for the first reading when the board never reported', () => {
    const view = liveView(
      snap({ reading: null, board: board({ online: false, lastSeenAt: null }) }),
      'open',
    )
    expect(view.main).toEqual({ kind: 'connecting' })
    expect(view.status).toEqual({ kind: 'waiting' })
  })

  it('AC-2: shows power as the hero first, then voltage, current, temperature and light', () => {
    const view = liveView(snap(), 'open')
    expect(view.status).toEqual({ kind: 'allNormal' })
    expect(view.tiles.map((t) => [t.metric, t.value, t.state, t.hero])).toEqual([
      ['wattage', 10.33, 'normal', true],
      ['voltage', 12.41, 'normal', false],
      ['current', 0.832, 'normal', false],
      ['temperature', 31.5, 'normal', false],
      ['light', 78, 'normal', false],
    ])
  })

  it('lights the tile a fault watches, in its severity', () => {
    const view = liveView(snap({ openFaults: [fault()] }), 'open')
    expect(view.status).toMatchObject({ kind: 'fault', fault: { type: 'overheat' } })
    expect(view.tiles.find((t) => t.metric === 'temperature')).toMatchObject({
      state: 'fault',
      severity: 'critical',
    })
  })

  it('counts two or more faults', () => {
    const view = liveView(
      snap({ openFaults: [fault(), fault({ id: 2, type: 'shading', severity: 'warning' })] }),
      'open',
    )
    expect(view.status).toEqual({ kind: 'faults', count: 2 })
  })

  it('AC-3: offline turns the badge, the status line and every tile stale', () => {
    const view = liveView(
      snap({
        board: board({ online: false }),
        openFaults: [fault(), fault({ id: 2, type: 'offline', metricUnit: 's', triggerValue: 35 })],
      }),
      'open',
    )
    expect(view.main).toEqual({ kind: 'offline', since: '2026-12-03T10:00:00.000Z' })
    expect(view.extra).toBeNull()
    expect(view.status).toMatchObject({ kind: 'fault', fault: { type: 'offline' } })
    expect(view.tiles.every((t) => t.state === 'stale' && t.staleAt === reading().receivedAt)).toBe(
      true,
    )
  })

  it('AC-6: reconnecting wins over online, hides the extra badge and greys every tile', () => {
    const view = liveView(
      snap({ board: board({ demo: true }), openFaults: [fault()] }),
      'reconnecting',
    )
    expect(view.main).toEqual({ kind: 'reconnecting' })
    expect(view.extra).toBeNull()
    // The status line keeps the last snapshot's; the badge carries the link problem.
    expect(view.status).toMatchObject({ kind: 'fault', fault: { type: 'overheat' } })
    expect(view.tiles.every((t) => t.state === 'stale' && t.staleAt === reading().receivedAt)).toBe(
      true,
    )
  })

  it('AC-7: reconnecting wins over offline in the badge', () => {
    expect(liveView(snap({ board: board({ online: false }) }), 'reconnecting').main).toEqual({
      kind: 'reconnecting',
    })
  })

  it('shows connecting until the stream first opens, even with a snapshot', () => {
    const view = liveView(snap({ board: board({ dark: true }) }), 'connecting')
    expect(view.main).toEqual({ kind: 'connecting' })
    expect(view.extra).toBeNull()
    expect(view.tiles.every((t) => t.state === 'normal')).toBe(true)
  })

  it('adds demo over night while online', () => {
    expect(liveView(snap({ board: board({ dark: true }) }), 'open').extra).toBe('night')
    expect(liveView(snap({ board: board({ dark: true, demo: true }) }), 'open').extra).toBe('demo')
  })
})

describe('nextLink', () => {
  it('follows the Link state table', () => {
    expect(nextLink('connecting', 'open')).toBe('open')
    expect(nextLink('connecting', 'error')).toBe('connecting')
    expect(nextLink('open', 'error')).toBe('reconnecting')
    expect(nextLink('open', 'silent')).toBe('reconnecting')
    expect(nextLink('reconnecting', 'error')).toBe('reconnecting')
    expect(nextLink('reconnecting', 'open')).toBe('open')
  })
})

describe('sortFaults and secondsSince', () => {
  it('puts critical first, then newest', () => {
    const sorted = sortFaults([
      fault({ id: 1, severity: 'warning', openedAt: '2026-12-03T10:00:09.000Z' }),
      fault({ id: 2, openedAt: '2026-12-03T10:00:01.000Z' }),
      fault({ id: 3, openedAt: '2026-12-03T10:00:05.000Z' }),
    ])
    expect(sorted.map((f) => f.id)).toEqual([3, 2, 1])
  })

  it('counts whole seconds and never goes negative', () => {
    expect(secondsSince('2026-12-03T10:00:00.000Z', Date.parse('2026-12-03T10:00:35.900Z'))).toBe(
      35,
    )
    expect(secondsSince('2026-12-03T10:00:00.000Z', Date.parse('2026-12-03T09:59:59.000Z'))).toBe(0)
  })
})
