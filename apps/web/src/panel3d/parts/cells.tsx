import type { Severity } from '@solar/shared'
import type { CanvasTexture } from 'three'
import { colors } from '@/ui/tokens'
import { cellAt, isShadedCell, type Vec3 } from '../panel-model'
import {
  BACKING_DEPTH,
  CELL_AREA,
  CELL_DEPTH,
  CELL_GAP,
  CELL_RAISE,
  CELL_SIZE,
  ROUGHNESS,
} from '../scene-style'
import { GlowMaterial } from './glow'
import { Halo } from './halo'

const CELL_Z = BACKING_DEPTH / 2 + CELL_RAISE - CELL_DEPTH / 2

/** The centre of cell `index` in panel space. */
const cellCenter = (index: number): Vec3 => {
  const { column, row } = cellAt(index)
  return [
    -CELL_AREA.width / 2 + CELL_GAP + CELL_SIZE.width / 2 + column * (CELL_SIZE.width + CELL_GAP),
    CELL_AREA.height / 2 - CELL_GAP - CELL_SIZE.height / 2 - row * (CELL_SIZE.height + CELL_GAP),
    CELL_Z,
  ]
}

// The shaded block's centre and size: the middle of cells 6 and 11 (columns 2
// to 3, rows 1 to 2).
const SHADED_FIRST = cellCenter(6)
const SHADED_LAST = cellCenter(11)
const SHADED_CENTER: Vec3 = [
  (SHADED_FIRST[0] + SHADED_LAST[0]) / 2,
  (SHADED_FIRST[1] + SHADED_LAST[1]) / 2,
  CELL_Z + 0.04,
]
const SHADED_SIZE = [2 * CELL_SIZE.width + CELL_GAP, 2 * CELL_SIZE.height + CELL_GAP] as const

const CELL_INDEXES = Array.from({ length: 12 }, (_, index) => index)

export type CellsProps = {
  /** One severity (or null) per cell, from `cellGlows`. */
  readonly glows: readonly (Severity | null)[]
  readonly halo: CanvasTexture
  readonly reducedMotion: boolean
}

/**
 * The backing plate in `cellLine` with 12 raised cells in `cell`: the gaps
 * read as the thin raised lines. Each cell has its own material, so shading
 * and low output can light different cells.
 */
export function Cells({ glows, halo, reducedMotion }: CellsProps) {
  const all = glows[0] ?? null
  // One halo over the lit block: the whole area for low output, else the shaded corner.
  const shaded =
    all === null
      ? (glows.find((_, index) => isShadedCell(index) && glows[index] !== null) ?? null)
      : null
  return (
    <group>
      <mesh>
        <boxGeometry args={[CELL_AREA.width, CELL_AREA.height, BACKING_DEPTH]} />
        <meshStandardMaterial color={colors.cellLine} roughness={ROUGHNESS} toneMapped={false} />
      </mesh>
      {CELL_INDEXES.map((index) => (
        <mesh key={index} position={cellCenter(index)}>
          <boxGeometry args={[CELL_SIZE.width, CELL_SIZE.height, CELL_DEPTH]} />
          <GlowMaterial
            color={colors.cell}
            glow={glows[index] ?? null}
            reducedMotion={reducedMotion}
          />
        </mesh>
      ))}
      <Halo
        texture={halo}
        glow={all}
        position={[0, 0, CELL_Z + 0.04]}
        size={[CELL_AREA.width, CELL_AREA.height]}
        reducedMotion={reducedMotion}
      />
      <Halo
        texture={halo}
        glow={shaded}
        position={SHADED_CENTER}
        size={SHADED_SIZE}
        reducedMotion={reducedMotion}
      />
    </group>
  )
}
