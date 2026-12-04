// Scene geometry and look (spec 0007, Scene; design.md, 3D scene style), in
// scene units. "About" values are starting points that task 8 tunes on the
// real phones and the projector, then records in design.md.
import type { Severity } from '@solar/shared'
import { colors } from '@/ui/tokens'
import { CELL_COLUMNS, CELL_ROWS } from './panel-model'

/** The cell area, the thumbnail's 68 × 46 ratio. */
export const CELL_AREA = { width: 2.0, height: 1.35 } as const
export const CELL_GAP = 0.02
export const CELL_RAISE = 0.005
export const CELL_DEPTH = 0.01
export const BACKING_DEPTH = 0.03

export const CELL_SIZE = {
  width: (CELL_AREA.width - (CELL_COLUMNS + 1) * CELL_GAP) / CELL_COLUMNS,
  height: (CELL_AREA.height - (CELL_ROWS + 1) * CELL_GAP) / CELL_ROWS,
} as const

export const FRAME = { width: 0.06, depth: 0.05, metalness: 0.3 } as const

/** The panel leans back 20° about x. */
export const PANEL_LEAN = (-20 * Math.PI) / 180

export const JUNCTION_BOX = { size: [0.34, 0.22, 0.1], y: 0.4 } as const
export const CONTROLLER = { size: [0.26, 0.14, 0.06], position: [-0.8, 0.72, 0.05] } as const
export const WIRE_RADIUS = 0.018

export const ROUGHNESS = 0.8

/** About: emissive intensity of a lit part, and the halo's opacity and size. */
export const EMISSIVE_ON = 1.6
export const HALO_OPACITY = 0.35
export const HALO_SCALE = 1.6

export const CONTACT_SHADOW = { y: -1.15, opacity: 0.35, scale: 4, blur: 2.4, far: 1.6 } as const

export const LIGHT = {
  hemisphere: 0.9,
  key: 1.6,
  keyPosition: [2, 3, 4],
} as const

export const GLOW_COLOR: Readonly<Record<Severity, string>> = {
  critical: colors.glowCritical,
  warning: colors.glowWarning,
}
