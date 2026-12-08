import { FAULT_TYPES } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { faultPart } from './fault-part'
import { formatClock } from './format'
import { durations, easings } from './motion'

describe('faultPart (AC-10)', () => {
  it.each([
    ['overheat', 'junction_box'],
    ['shading', 'cells_shaded'],
    ['low_output', 'cells_all'],
    ['panel_cut', 'wiring'],
    ['offline', 'controller'],
  ] as const)('%s lights %s', (type, part) => {
    expect(faultPart(type)).toBe(part)
  })

  it('covers every fault type', () => {
    expect(FAULT_TYPES.map(faultPart)).toHaveLength(FAULT_TYPES.length)
  })
})

describe('formatClock', () => {
  const iso = new Date(2026, 11, 2, 9, 5, 7).toISOString()

  it('shows device local 24 hour time', () => {
    expect(formatClock(iso)).toBe('09:05')
    expect(formatClock(new Date(2026, 11, 2, 14, 32).toISOString())).toBe('14:32')
  })

  it('adds seconds when asked', () => {
    expect(formatClock(iso, true)).toBe('09:05:07')
  })
})

describe('motion.ts (AC-4)', () => {
  it('matches the duration and easing tokens in theme.css', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8')
    const expectVar = (name: string, value: string) =>
      expect(css).toMatch(new RegExp(`--${name}:\\s*${value.replace(/[().]/g, '\\$&')};`))
    expectVar('dur-fast-2', `${durations.fast2}ms`)
    expectVar('dur-mod-1', `${durations.mod1}ms`)
    expectVar('dur-mod-2', `${durations.mod2}ms`)
    expectVar('dur-slow-1', `${durations.slow1}ms`)
    expectVar('dur-slow-2', `${durations.slow2}ms`)
    expectVar('ease-standard', `cubic-bezier(${easings.standard.join(', ')})`)
    expectVar('ease-enter', `cubic-bezier(${easings.enter.join(', ')})`)
    expectVar('ease-exit', `cubic-bezier(${easings.exit.join(', ')})`)
  })
})
