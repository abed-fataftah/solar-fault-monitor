import type { Severity } from '@solar/shared'
import type { CanvasTexture } from 'three'
import { colors } from '@/ui/tokens'
import type { Vec3 } from '../panel-model'
import { BACKING_DEPTH, JUNCTION_BOX } from '../scene-style'
import { GlowMaterial } from './glow'
import { Halo } from './halo'

const [W, H, D] = JUNCTION_BOX.size

/** On the back of the panel, centred in x, above the middle. */
const JUNCTION_BOX_POSITION: Vec3 = [0, JUNCTION_BOX.y, -BACKING_DEPTH / 2 - D / 2]

export type PartProps = {
  readonly glow: Severity | null
  readonly halo: CanvasTexture
  readonly reducedMotion: boolean
}

/** The junction box: lights for an overheat. */
export function JunctionBox({ glow, halo, reducedMotion }: PartProps) {
  return (
    <group>
      <mesh position={JUNCTION_BOX_POSITION}>
        <boxGeometry args={[W, H, D]} />
        <GlowMaterial color={colors.surfaceRaised} glow={glow} reducedMotion={reducedMotion} />
      </mesh>
      <Halo
        texture={halo}
        glow={glow}
        position={JUNCTION_BOX_POSITION}
        size={[W, H]}
        reducedMotion={reducedMotion}
      />
    </group>
  )
}
