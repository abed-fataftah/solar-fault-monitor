import { encodeFaultMask, type ReadingPost } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { planTransitions, type OpenFault } from './transitions.ts'

const AT = new Date('2026-12-03T10:00:00.000Z')
const LIMITS = { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 }

const post = (over: Partial<ReadingPost> = {}): ReadingPost => ({
  v: 1,
  sessionId: '9f3c2a1b',
  seq: 1,
  flags: 0,
  faultMask: 0,
  faultAgesMs: [],
  voltageV: 12.4,
  currentA: 0.8,
  tempC: 31.5,
  lightPct: 78,
  dustPct: 12,
  raw: { voltage: 512, current: 300, temp: 180, light: 800, dust: 120 },
  ...over,
})

const plan = (body: ReadingPost, openFaults: readonly OpenFault[] = [], limits = LIMITS) =>
  planTransitions({ openFaults, post: body, readingId: 7, receivedAt: AT, limits })

describe('planTransitions (AC-6)', () => {
  it('does nothing for a normal reading with no open fault', () => {
    expect(plan(post())).toEqual({ open: [], worse: [], clear: [] })
  })

  it('opens overheat with its trigger, limit and detection time', () => {
    const result = plan(post({ faultMask: 1, faultAgesMs: [2000], tempC: 51 }))
    expect(result.open).toEqual([
      {
        type: 'overheat',
        demo: false,
        triggerValue: 51,
        limitValue: 50,
        worstValue: 51,
        detectedAt: new Date(AT.getTime() - 2000),
        openedAt: AT,
        openReadingId: 7,
      },
    ])
    expect(result.worse).toEqual([])
    expect(result.clear).toEqual([])
  })

  it('raises worst_value only when the new value is worse', () => {
    const open = [{ id: 3, type: 'overheat', worstValue: 55 }] as const
    expect(plan(post({ faultMask: 1, faultAgesMs: [9000], tempC: 58 }), open).worse).toEqual([
      { id: 3, worstValue: 58 },
    ])
    expect(plan(post({ faultMask: 1, faultAgesMs: [9000], tempC: 52 }), open)).toEqual({
      open: [],
      worse: [],
      clear: [],
    })
  })

  it('uses "lower is worse" for shading', () => {
    const open = [{ id: 4, type: 'shading', worstValue: 20 }] as const
    const mask = encodeFaultMask(['shading'])
    expect(plan(post({ faultMask: mask, faultAgesMs: [1], lightPct: 12 }), open).worse).toEqual([
      { id: 4, worstValue: 12 },
    ])
  })

  it('clears a fault whose bit is now clear', () => {
    const open = [{ id: 3, type: 'overheat', worstValue: 58 }] as const
    expect(plan(post(), open)).toEqual({ open: [], worse: [], clear: [{ id: 3 }] })
  })

  it('handles a mixed mask: overheat and shading open together, each with its own age', () => {
    const mask = encodeFaultMask(['overheat', 'shading'])
    const result = plan(
      post({ faultMask: mask, faultAgesMs: [3000, 1000], tempC: 60, lightPct: 15 }),
    )
    expect(result.open.map((f) => [f.type, f.triggerValue, f.limitValue, f.detectedAt])).toEqual([
      ['overheat', 60, 50, new Date(AT.getTime() - 3000)],
      ['shading', 15, 30, new Date(AT.getTime() - 1000)],
    ])
  })

  it('opens with a null limit when no limits are saved', () => {
    const result = planTransitions({
      openFaults: [],
      post: post({ faultMask: 1, faultAgesMs: [0], tempC: 51 }),
      readingId: 7,
      receivedAt: AT,
      limits: null,
    })
    expect(result.open[0]?.limitValue).toBeNull()
  })

  it('opens with a null limit when the saved map lacks that key', () => {
    const result = plan(post({ faultMask: 1, faultAgesMs: [0], tempC: 51 }), [], { pc: 1 } as never)
    expect(result.open[0]?.limitValue).toBeNull()
  })

  it('takes the reading demo flag for every fault it opens', () => {
    const mask = encodeFaultMask(['overheat', 'panel_cut'])
    const result = plan(post({ flags: 0b10, faultMask: mask, faultAgesMs: [0, 0] }))
    expect(result.open.map((f) => f.demo)).toEqual([true, true])
  })
})
