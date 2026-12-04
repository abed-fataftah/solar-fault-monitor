import { colors } from '@/ui/tokens'
import type { Vec3 } from '../panel-model'
import { CELL_AREA, FRAME, ROUGHNESS } from '../scene-style'

const HALF_W = CELL_AREA.width / 2 + FRAME.width / 2
const HALF_H = CELL_AREA.height / 2 + FRAME.width / 2
const OUTER_W = CELL_AREA.width + 2 * FRAME.width

const BARS: readonly { readonly position: Vec3; readonly size: Vec3 }[] = [
  { position: [0, HALF_H, 0], size: [OUTER_W, FRAME.width, FRAME.depth] },
  { position: [0, -HALF_H, 0], size: [OUTER_W, FRAME.width, FRAME.depth] },
  { position: [-HALF_W, 0, 0], size: [FRAME.width, CELL_AREA.height, FRAME.depth] },
  { position: [HALF_W, 0, 0], size: [FRAME.width, CELL_AREA.height, FRAME.depth] },
]

/** The aluminium frame around the cell area, in `input`. It never glows. */
export function Frame() {
  return (
    <group>
      {BARS.map(({ position, size }) => (
        <mesh key={position.join()} position={position}>
          <boxGeometry args={size} />
          <meshStandardMaterial
            color={colors.input}
            roughness={ROUGHNESS}
            metalness={FRAME.metalness}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  )
}
