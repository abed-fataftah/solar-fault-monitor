import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colors, type ColorToken } from './tokens'

// Spec 0004, AC-1: theme.css and tokens.ts hold the same hex values, and every
// text pair the design uses meets WCAG contrast.

const themeCss = readFileSync(new URL('./theme.css', import.meta.url), 'utf8')

const camel = (kebab: string): string =>
  kebab.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())

/** Every `--name: #hex;` declaration in theme.css, keyed by its camel case name. */
const cssHexes = (): ReadonlyMap<string, string> =>
  new Map(
    [...themeCss.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map(
      ([, name, hex]) => [camel(name ?? ''), (hex ?? '').toUpperCase()] as const,
    ),
  )

describe('token drift', () => {
  it('has a tokens.ts entry with the same hex for every hex in theme.css', () => {
    const css = cssHexes()
    expect(css.size).toBeGreaterThan(0)
    for (const [name, hex] of css) {
      expect({ name, hex: colors[name as ColorToken]?.toUpperCase() }).toEqual({ name, hex })
    }
  })

  it('has a theme.css variable with the same hex for every colour in tokens.ts', () => {
    const css = cssHexes()
    for (const [name, hex] of Object.entries(colors)) {
      expect({ name, hex: css.get(name) }).toEqual({ name, hex: hex.toUpperCase() })
    }
  })
})

// WCAG 2 relative luminance and contrast ratio.
const channel = (value: number): number => {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const luminance = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 0xff
  const g = (n >> 8) & 0xff
  const b = n & 0xff
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

type Pair = readonly [text: ColorToken, on: ColorToken]

const TEXT_PAIRS: readonly Pair[] = [
  ['foreground', 'background'],
  ['foreground', 'card'],
  ['foreground', 'surfaceRaised'],
  ['mutedForeground', 'background'],
  ['mutedForeground', 'card'],
  ['textSubtle', 'background'],
  ['textSubtle', 'card'],
  ['textSubtle', 'surfaceRaised'],
  ['primaryForeground', 'primary'],
  ['brandForeground', 'brand'],
  ['okForeground', 'ok'],
  ['warningForeground', 'warning'],
  ['criticalForeground', 'critical'],
  ['demoForeground', 'demo'],
  ['ring', 'background'],
  ['ring', 'surfaceRaised'],
  ['causeText', 'critical'],
  ['criticalValue', 'critical'],
]

describe('contrast', () => {
  it.each(TEXT_PAIRS)('%s on %s is at least 4.5:1', (text, on) => {
    expect(contrast(colors[text], colors[on])).toBeGreaterThanOrEqual(4.5)
  })

  it('input boundary on background is at least 3:1', () => {
    expect(contrast(colors.input, colors.background)).toBeGreaterThanOrEqual(3)
  })
})
