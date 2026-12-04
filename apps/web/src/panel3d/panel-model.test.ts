import type {
  BoardStatus,
  FaultDto,
  FaultType,
  LiveSnapshot,
  ReadingDto,
  Severity,
} from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { sortFaults } from '@/live/live-model'
import { cellGlows, isShadedCell, nextFocus, panelView, partGlows, pickFocus } from './panel-model'

const SEVERITY: Readonly<Record<FaultType, Severity>> = {
  overheat: 'critical',
  panel_cut: 'critical',
  offline: 'critical',
  shading: 'warning',
  low_output: 'warning',
}

const fault = (type: FaultType, over: Partial<FaultDto> = {}): FaultDto => ({
  id: 1,
  type,
  demo: false,
  severity: SEVERITY[type],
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

const reading: ReadingDto = {
  id: 10,
  receivedAt: '2026-12-03T10:00:00.000Z',
  voltageV: 12.41,
  currentA: 0.832,
  wattageW: 10.33,
  tempC: 62,
  lightPct: 78,
  dustPct: 12,
  dark: false,
  demo: false,
  faultTypes: [],
}

const board = (over: Partial<BoardStatus> = {}): BoardStatus => ({
  online: true,
  lastSeenAt: reading.receivedAt,
  dark: false,
  demo: false,
  limits: null,
  ...over,
})

const snap = (over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({
  board: board(),
  reading,
  openFaults: [],
  ...over,
})

const SHADED = [6, 7, 10, 11]
const lit = (cells: readonly (Severity | null)[]) =>
  cells.flatMap((glow, index) => (glow === null ? [] : [index]))

describe('partGlows and cellGlows (AC-1, AC-3)', () => {
  it('marks the bottom right 2 × 2 block as shaded', () => {
    expect(Array.from({ length: 12 }, (_, i) => i).filter(isShadedCell)).toEqual(SHADED)
  })

  it('lights nothing with no open fault', () => {
    expect(partGlows([])).toEqual({ junction_box: null, wiring: null, controller: null })
    expect(lit(cellGlows([]))).toEqual([])
  })

  it.each([
    ['overheat', 'junction_box', 'critical'],
    ['panel_cut', 'wiring', 'critical'],
    ['offline', 'controller', 'critical'],
  ] as const)('%s lights only the %s, %s', (type, part, severity) => {
    const faults = [fault(type)]
    expect(partGlows(faults)).toEqual({
      junction_box: null,
      wiring: null,
      controller: null,
      [part]: severity,
    })
    expect(lit(cellGlows(faults))).toEqual([])
  })

  it('shading lights only the four shaded cells in warning', () => {
    const cells = cellGlows([fault('shading')])
    expect(lit(cells)).toEqual(SHADED)
    expect(new Set(SHADED.map((i) => cells[i]))).toEqual(new Set(['warning']))
    expect(partGlows([fault('shading')])).toEqual({
      junction_box: null,
      wiring: null,
      controller: null,
    })
  })

  it('low output lights all 12 cells in warning', () => {
    const cells = cellGlows([fault('low_output')])
    expect(lit(cells)).toHaveLength(12)
    expect(new Set(cells)).toEqual(new Set(['warning']))
  })

  it('shading plus low output lights all 12 cells, the shaded four in the worse colour', () => {
    const cells = cellGlows([
      fault('low_output', { id: 1 }),
      fault('shading', { id: 2, severity: 'critical' }),
    ])
    expect(lit(cells)).toHaveLength(12)
    expect(SHADED.map((i) => cells[i])).toEqual(['critical', 'critical', 'critical', 'critical'])
    expect(cells.filter((glow) => glow === 'warning')).toHaveLength(8)
  })

  it('overheat plus panel cut lights both parts', () => {
    expect(partGlows([fault('overheat', { id: 1 }), fault('panel_cut', { id: 2 })])).toEqual({
      junction_box: 'critical',
      wiring: 'critical',
      controller: null,
    })
  })
})

describe('pickFocus (AC-3, AC-7)', () => {
  const sorted = sortFaults([
    fault('shading', { id: 2, openedAt: '2026-12-03T10:00:05.000Z' }),
    fault('overheat', { id: 1 }),
  ])

  it('gives the requested fault when it is open', () => {
    expect(pickFocus(sorted, 2)).toBe(2)
  })

  it('falls back to the first sorted fault (critical first) for a cleared id', () => {
    expect(pickFocus(sorted, 99)).toBe(1)
    expect(pickFocus(sorted, null)).toBe(1)
  })

  it('gives null when nothing is open', () => {
    expect(pickFocus([], 3)).toBeNull()
  })
})

describe('nextFocus (AC-6)', () => {
  const now = Date.parse('2026-12-03T10:01:00.000Z')
  const overheat = fault('overheat', { id: 1 })
  const shading = fault('shading', { id: 2, openedAt: '2026-12-03T10:00:30.000Z' })

  it('a new fault 11 000 ms after a touch takes focus and moves the camera', () => {
    expect(
      nextFocus({
        prevOpenIds: [1],
        sorted: sortFaults([overheat, shading]),
        focusId: 1,
        lastTouchAt: now - 11_000,
        now,
      }),
    ).toEqual({ focusId: 2, moveCamera: true })
  })

  it('a new fault 3000 ms after a touch takes focus without a camera move', () => {
    expect(
      nextFocus({
        prevOpenIds: [1],
        sorted: sortFaults([overheat, shading]),
        focusId: 1,
        lastTouchAt: now - 3000,
        now,
      }),
    ).toEqual({ focusId: 2, moveCamera: false })
  })

  it('of two new faults at once, the later openedAt wins', () => {
    const later = fault('panel_cut', { id: 3, openedAt: '2026-12-03T10:00:40.000Z' })
    expect(
      nextFocus({
        prevOpenIds: [],
        sorted: sortFaults([shading, later]),
        focusId: null,
        lastTouchAt: 0,
        now,
      }),
    ).toEqual({ focusId: 3, moveCamera: true })
  })

  it('the focused fault clearing passes focus on without a move', () => {
    expect(
      nextFocus({
        prevOpenIds: [1, 2],
        sorted: [shading],
        focusId: 1,
        lastTouchAt: 0,
        now,
      }),
    ).toEqual({ focusId: 2, moveCamera: false })
  })

  it('keeps focus when nothing new opened and the focus is still open', () => {
    expect(
      nextFocus({ prevOpenIds: [1, 2], sorted: [overheat], focusId: 1, lastTouchAt: 0, now }),
    ).toEqual({ focusId: 1, moveCamera: false })
  })
})

const labelOf = (view: ReturnType<typeof panelView>, metric: string) =>
  view.labels.find((label) => label.metric === metric)

describe('panelView labels (AC-4)', () => {
  it('shows no label before the first snapshot or reading', () => {
    expect(panelView(undefined, 'connecting', null).labels).toEqual([])
    expect(panelView(snap({ reading: null }), 'open', null).labels).toEqual([])
  })

  it('an overheat makes the temperature label glow critical', () => {
    const view = panelView(snap({ openFaults: [fault('overheat')] }), 'open', 1)
    expect(labelOf(view, 'temperature')).toMatchObject({ state: 'fault', severity: 'critical' })
    expect(labelOf(view, 'voltage')?.state).toBe('normal')
    expect(view.focus?.id).toBe(1)
  })

  it.each([
    [
      'the board is offline',
      snap({ board: board({ online: false }), openFaults: [fault('offline')] }),
      'open',
    ],
    ['the link is reconnecting', snap({ openFaults: [fault('offline')] }), 'reconnecting'],
  ] as const)(
    'every label goes stale with no glow while %s, the controller still glows',
    (_, s, link) => {
      const view = panelView(s, link, null)
      expect(view.labels).toHaveLength(5)
      for (const label of view.labels) {
        expect(label.state).toBe('stale')
        expect(label.severity).toBeUndefined()
        expect(label.staleAt).toBe(reading.receivedAt)
      }
      expect(view.parts.controller).toBe('critical')
    },
  )

  it('pins every label at its anchor', () => {
    const view = panelView(snap(), 'open', null)
    expect(view.labels.map((label) => label.metric).toSorted()).toEqual([
      'current',
      'light',
      'temperature',
      'voltage',
      'wattage',
    ])
    expect(labelOf(view, 'temperature')?.anchor).toEqual([0, 0.62, 0.06])
  })
})
