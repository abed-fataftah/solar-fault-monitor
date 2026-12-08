import type { FaultType } from '@solar/shared'

/** The panel part a fault lights up, in the thumbnail and in the 3D scene. */
export type PanelPart = 'junction_box' | 'cells_shaded' | 'cells_all' | 'wiring' | 'controller'

const assertNever = (value: never): never => {
  throw new Error(`Unhandled fault type: ${String(value)}`)
}

/** Exhaustive over FaultType (spec 0004, AC-10): a new type fails to compile here. */
export const faultPart = (type: FaultType): PanelPart => {
  switch (type) {
    case 'overheat':
      return 'junction_box'
    case 'shading':
      return 'cells_shaded'
    case 'low_output':
      return 'cells_all'
    case 'panel_cut':
      return 'wiring'
    case 'offline':
      return 'controller'
    default:
      return assertNever(type)
  }
}
