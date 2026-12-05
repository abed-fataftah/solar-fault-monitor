import { describe, expect, it } from 'vitest'
import { durationParts, formatDuration, interpolate, ISOLATE_END, ISOLATE_START } from './text'

const TIME = { s: '{{count}} s', min: '{{count}} min', h: '{{count}} h', d: '{{count}} d' }

describe('interpolate', () => {
  it('fills placeholders and turns <bdi> into isolates', () => {
    expect(
      interpolate('<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>', {
        trigger: '64.2 °C',
        limit: '50.0 °C',
      }),
    ).toBe(`${ISOLATE_START}64.2 °C${ISOLATE_END}, limit ${ISOLATE_START}50.0 °C${ISOLATE_END}`)
  })

  it('leaves an unknown placeholder as it is', () => {
    expect(interpolate('{{a}} {{b}}', { a: 1 })).toBe('1 {{b}}')
  })
})

describe('durationParts', () => {
  it.each([
    [0, { s: 0 }],
    [59_999, { s: 59 }],
    [60_000, { min: 1 }],
    [3 * 60_000 + 40_000, { min: 3 }],
    [3_600_000, { h: 1 }],
    [3_600_000 + 25 * 60_000, { h: 1, min: 25 }],
    [-5_000, { s: 0 }],
    [24 * 3_600_000, { d: 1 }],
    [24 * 3_600_000 - 1, { h: 23, min: 59 }],
    [25.5 * 3_600_000, { d: 1, h: 1 }],
    [(2 * 24 + 3) * 3_600_000 + 59 * 60_000, { d: 2, h: 3 }],
  ] as const)('%i ms is %o', (ms, parts) => {
    expect(durationParts(ms)).toEqual(parts)
  })
})

describe('formatDuration', () => {
  it.each([
    [42_000, '42 s'],
    [3 * 60_000 + 40_000, '3 min'],
    [3_600_000 + 25 * 60_000, '1 h 25 min'],
    [2 * 3_600_000, '2 h'],
    [24 * 3_600_000, '1 d'],
    [25.5 * 3_600_000, '1 d 1 h'],
    [48 * 3_600_000, '2 d'],
    [(26 * 60 + 5) * 60_000, '1 d 2 h'],
  ])('%i ms reads %s', (ms, text) => {
    expect(formatDuration(ms, TIME)).toBe(text)
  })
})
