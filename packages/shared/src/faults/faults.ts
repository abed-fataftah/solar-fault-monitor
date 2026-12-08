// The fault table, protocol version 1 (spec 0002, "Fault table").
// The single source of truth. firmware/uno/include/protocol.h mirrors the bits
// and the limit keys; changing either one bumps PROTOCOL_VERSION.
import { z } from 'zod'

export const PROTOCOL_VERSION = 1

export const FAULT_TYPES = ['overheat', 'low_output', 'panel_cut', 'shading', 'offline'] as const
export const FaultTypeSchema = z.enum(FAULT_TYPES)
export type FaultType = z.infer<typeof FaultTypeSchema>

/** Faults the Uno decides and sends as bits. `offline` is server only, never on the wire. */
export type BoardFaultType = Exclude<FaultType, 'offline'>

/** Index = bit position in `faultMask`. Bits 4 to 7 are reserved. */
export const BOARD_FAULT_BITS = [
  'overheat',
  'low_output',
  'panel_cut',
  'shading',
] as const satisfies readonly BoardFaultType[]

/** Highest valid `faultMask` (bits 0 to 3). */
export const FAULT_MASK_MAX = 0b1111

/** Flags byte: bit 0 = dark (night, never a fault), bit 1 = demo. */
export const FLAG_BITS = { dark: 0b01, demo: 0b10 } as const
export const FLAGS_MAX = 0b11

export const LIMIT_KEYS = ['ot', 'pc', 'lo', 'sh', 'dk'] as const
export type LimitKey = (typeof LIMIT_KEYS)[number]

export const SeveritySchema = z.enum(['critical', 'warning'])
export type Severity = z.infer<typeof SeveritySchema>

/** Units used on the wire, in the DB and by `formatValue`. */
export const MetricUnitSchema = z.enum(['V', 'A', 'W', '°C', '%', 's'])
export type MetricUnit = z.infer<typeof MetricUnitSchema>

/** What a fault watches. `wattage` is derived (V × A); `offline_s` is seconds since the last reading. */
export type FaultMetric = 'temp_c' | 'wattage' | 'voltage_v' | 'light_pct' | 'offline_s'

export type FaultSpec = {
  readonly metric: FaultMetric
  readonly unit: MetricUnit
  /** Which direction is worse, for `worst_value`. */
  readonly worse: 'higher' | 'lower'
  /** Board limit key, or the `settings` column for `offline`. */
  readonly limit: LimitKey | 'offline_after_s'
  readonly severity: Severity
}

const assertNever = (value: never): never => {
  throw new Error(`Unhandled fault type: ${String(value)}`)
}

/** Exhaustive over FaultType: adding a type without a row here fails to compile. */
export const faultSpec = (type: FaultType): FaultSpec => {
  switch (type) {
    case 'overheat':
      return { metric: 'temp_c', unit: '°C', worse: 'higher', limit: 'ot', severity: 'critical' }
    case 'low_output':
      return { metric: 'wattage', unit: 'W', worse: 'lower', limit: 'lo', severity: 'warning' }
    case 'panel_cut':
      return { metric: 'voltage_v', unit: 'V', worse: 'lower', limit: 'pc', severity: 'critical' }
    case 'shading':
      return { metric: 'light_pct', unit: '%', worse: 'lower', limit: 'sh', severity: 'warning' }
    case 'offline':
      return {
        metric: 'offline_s',
        unit: 's',
        worse: 'higher',
        limit: 'offline_after_s',
        severity: 'critical',
      }
    default:
      return assertNever(type)
  }
}

export const severityOf = (type: FaultType): Severity => faultSpec(type).severity

export const metricUnitOf = (type: FaultType): MetricUnit => faultSpec(type).unit

/** True when `candidate` is worse than `current` for this fault type. */
export const isWorse = (type: FaultType, candidate: number, current: number): boolean =>
  faultSpec(type).worse === 'higher' ? candidate > current : candidate < current

/** The new `worst_value` after seeing `candidate`. */
export const worstOf = (type: FaultType, current: number, candidate: number): number =>
  isWorse(type, candidate, current) ? candidate : current

/** Set bits in a mask (Kernighan). Used to check `faultAgesMs.length`. */
export const countBits = (mask: number): number => {
  const step = (m: number, n: number): number => (m === 0 ? n : step(m & (m - 1), n + 1))
  return step(mask, 0)
}

/** Fault types set in the mask, lowest bit first (the order of `faultAgesMs`). Reserved bits are ignored. */
export const decodeFaultMask = (mask: number): readonly BoardFaultType[] =>
  BOARD_FAULT_BITS.filter((_, bit) => (mask & (1 << bit)) !== 0)

export const encodeFaultMask = (types: readonly BoardFaultType[]): number =>
  types.reduce((mask, type) => mask | (1 << BOARD_FAULT_BITS.indexOf(type)), 0)

export type Flags = { readonly dark: boolean; readonly demo: boolean }

export const decodeFlags = (flags: number): Flags => ({
  dark: (flags & FLAG_BITS.dark) !== 0,
  demo: (flags & FLAG_BITS.demo) !== 0,
})
