import { describe, expect, it } from 'vitest'
import {
  FAULT_TYPES,
  countBits,
  decodeFaultMask,
  decodeFlags,
  encodeFaultMask,
  faultSpec,
  isWorse,
  metricUnitOf,
  severityOf,
  worstOf,
  type FaultType,
} from './faults'

// A board only switch that forgets offline: the never check must not compile.
const label = (type: FaultType): string => {
  switch (type) {
    case 'overheat':
    case 'low_output':
    case 'panel_cut':
    case 'shading':
      return 'board'
    default: {
      // @ts-expect-error: 'offline' is not handled, so `type` is not `never`
      const unhandled: never = type
      return unhandled
    }
  }
}

describe('fault table', () => {
  it('has a spec row for every fault type', () => {
    expect(FAULT_TYPES.map((type) => faultSpec(type).severity)).toEqual([
      'critical',
      'warning',
      'critical',
      'warning',
      'critical',
    ])
  })

  it('maps each fault to its unit and limit', () => {
    const rows = FAULT_TYPES.map((type) => [type, metricUnitOf(type), faultSpec(type).limit])
    expect(rows).toEqual([
      ['overheat', '°C', 'ot'],
      ['low_output', 'W', 'lo'],
      ['panel_cut', 'V', 'pc'],
      ['shading', '%', 'sh'],
      ['offline', 's', 'offline_after_s'],
    ])
    expect(severityOf('shading')).toBe('warning')
  })

  it('fails to compile when a type is missing from an exhaustive switch', () => {
    expect(label('overheat')).toBe('board')
  })
})

describe('decodeFaultMask', () => {
  it('decodes 9 to overheat and shading, lowest bit first', () => {
    expect(decodeFaultMask(9)).toEqual(['overheat', 'shading'])
  })

  it('decodes 0 to no faults and 15 to all four board faults', () => {
    expect(decodeFaultMask(0)).toEqual([])
    expect(decodeFaultMask(15)).toEqual(['overheat', 'low_output', 'panel_cut', 'shading'])
  })

  it('ignores reserved bits (the schema rejects them first)', () => {
    expect(decodeFaultMask(16 | 4)).toEqual(['panel_cut'])
  })

  it('round trips with encodeFaultMask', () => {
    expect(encodeFaultMask(decodeFaultMask(11))).toBe(11)
  })

  it('counts set bits', () => {
    expect([0, 1, 9, 15, 255].map(countBits)).toEqual([0, 1, 2, 4, 8])
  })
})

describe('decodeFlags', () => {
  it('reads dark from bit 0 and demo from bit 1', () => {
    expect(decodeFlags(0)).toEqual({ dark: false, demo: false })
    expect(decodeFlags(1)).toEqual({ dark: true, demo: false })
    expect(decodeFlags(2)).toEqual({ dark: false, demo: true })
    expect(decodeFlags(3)).toEqual({ dark: true, demo: true })
  })
})

describe('worse comparison', () => {
  it('means higher for overheat and offline', () => {
    expect(isWorse('overheat', 70, 64.2)).toBe(true)
    expect(isWorse('overheat', 60, 64.2)).toBe(false)
    expect(isWorse('offline', 45, 31)).toBe(true)
  })

  it('means lower for shading, low output and panel cut', () => {
    expect(isWorse('shading', 10, 24)).toBe(true)
    expect(isWorse('low_output', 1.2, 2)).toBe(true)
    expect(isWorse('panel_cut', 0.9, 0.42)).toBe(false)
  })

  it('keeps the worst value', () => {
    expect(worstOf('overheat', 64.2, 70)).toBe(70)
    expect(worstOf('overheat', 64.2, 62)).toBe(64.2)
    expect(worstOf('shading', 24, 10)).toBe(10)
    expect(worstOf('shading', 24, 30)).toBe(24)
  })
})
