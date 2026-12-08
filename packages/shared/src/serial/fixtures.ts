// Golden serial examples from spec 0002, with the body each must become.
// The checksums are real. Feature 5 uses the same lines to test the boards.
import type { BoardLimits } from '../limits/limits'
import type { Limits, ReadingPost } from '../readings/readings'

export const GOLDEN_CONFIG_LINE = 'C,1,ot=60.0,pc=1.00,lo=2.50,sh=30,dk=10*4C'
export const GOLDEN_LIMITS: Limits = { ot: 60, pc: 1, lo: 2.5, sh: 30, dk: 10 }

export type GoldenReading = {
  readonly name: string
  readonly line: string
  readonly sessionId: string
  /** How long the ESP32 held the line before posting. */
  readonly holdMs: number
  readonly limits?: Limits
  readonly expected: ReadingPost
}

export const GOLDEN_READINGS: readonly GoldenReading[] = [
  {
    name: 'normal',
    line: 'R,1,1234,0,0,12.41,0.832,31.5,78,12,512,300,180,800,120,*66',
    sessionId: '9f3c2a1b',
    holdMs: 50,
    expected: {
      v: 1,
      sessionId: '9f3c2a1b',
      seq: 1234,
      flags: 0,
      faultMask: 0,
      faultAgesMs: [],
      voltageV: 12.41,
      currentA: 0.832,
      tempC: 31.5,
      lightPct: 78,
      dustPct: 12,
      raw: { voltage: 512, current: 300, temp: 180, light: 800, dust: 120 },
    },
  },
  {
    name: 'overheat, detected 1.84 s ago',
    line: 'R,1,1240,0,1,12.38,0.815,64.2,80,12,511,295,215,820,120,1840*61',
    sessionId: '9f3c2a1b',
    holdMs: 50,
    limits: GOLDEN_LIMITS,
    expected: {
      v: 1,
      sessionId: '9f3c2a1b',
      seq: 1240,
      flags: 0,
      faultMask: 1,
      faultAgesMs: [1890],
      voltageV: 12.38,
      currentA: 0.815,
      tempC: 64.2,
      lightPct: 80,
      dustPct: 12,
      raw: { voltage: 511, current: 295, temp: 215, light: 820, dust: 120 },
      limits: GOLDEN_LIMITS,
    },
  },
  {
    name: 'demo, overheat (5.2 s) + shading (0.9 s)',
    line: 'R,1,1300,2,9,0.42,0.010,61.0,24,12,17,4,212,240,120,5200:900*6F',
    sessionId: '9f3c2a1b',
    holdMs: 0,
    limits: GOLDEN_LIMITS,
    expected: {
      v: 1,
      sessionId: '9f3c2a1b',
      seq: 1300,
      flags: 2,
      faultMask: 9,
      faultAgesMs: [5200, 900],
      voltageV: 0.42,
      currentA: 0.01,
      tempC: 61,
      lightPct: 24,
      dustPct: 12,
      raw: { voltage: 17, current: 4, temp: 212, light: 240, dust: 120 },
      limits: GOLDEN_LIMITS,
    },
  },
]

/** The `L` line for these limits, byte for byte (spec 0014, AC-6): the ESP32 and Uno tests check against it. */
export const GOLDEN_LIMITS_LINE = 'L,1,ot=45.0,lo=2.50,sh=30*46'
export const GOLDEN_LIMITS_LINE_LIMITS: BoardLimits = { ot: 45, lo: 2.5, sh: 30 }
