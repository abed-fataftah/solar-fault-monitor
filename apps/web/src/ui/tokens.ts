// Code mirror of the colour, glow and radius values in theme.css (spec 0004,
// AC-1), for code that cannot read CSS (the 3D scene, tests). Keys are the camel
// case of the CSS variable name. tokens.test.ts fails if the two files differ.

export const colors = {
  background: '#0B1026',
  card: '#151C3B',
  surfaceRaised: '#1C2550',
  border: '#232B55',
  input: '#5A66A8',
  foreground: '#EEF0FF',
  mutedForeground: '#A7AED6',
  textSubtle: '#8C93C2',
  primary: '#EEF0FF',
  primaryForeground: '#0B1026',
  brand: '#3D5BF0',
  brandForeground: '#FFFFFF',
  ring: '#8FA6FF',
  ok: '#13203A',
  okForeground: '#9FE8C6',
  warning: '#2A2213',
  warningForeground: '#FFC46B',
  critical: '#2A1530',
  criticalForeground: '#FFA3A3',
  glowCritical: '#FF6B6B',
  glowWarning: '#FFB547',
  demo: '#221A48',
  demoForeground: '#CDBEFF',
  cell: '#24357F',
  primaryHover: '#FFFFFF',
  primaryPressed: '#D9DCF5',
  secondaryHover: '#26306A',
  causeText: '#D9DCF5',
  criticalValue: '#FFB1B1',
  onlineDot: '#7CE3B5',
  cellLine: '#3D55B8',
  borderCritical: '#57284F',
  borderWarning: '#5A4417',
  borderOk: '#1F3A4A',
  demoDashed: '#6B5BC4',
} as const

export type ColorToken = keyof typeof colors

/** The two glows: the only shadows, and only on a fault. */
export const glow = {
  critical: `0 0 0 1px ${colors.glowCritical}, 0 0 18px rgba(255, 107, 107, 0.35)`,
  warning: `0 0 0 1px ${colors.glowWarning}, 0 0 18px rgba(255, 181, 71, 0.3)`,
  partCritical: '0 0 12px 3px rgba(255, 107, 107, 0.65)',
  partWarning: '0 0 12px 3px rgba(255, 181, 71, 0.55)',
} as const

/** Radii in px. Pills use `rounded-full`. */
export const radii = {
  part: 3,
  barSm: 6,
  bar: 8,
  chip: 10,
  tile: 20,
  tab: 22,
  card: 24,
  sheet: 28,
} as const
