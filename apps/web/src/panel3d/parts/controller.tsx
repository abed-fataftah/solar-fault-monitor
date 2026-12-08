import { colors } from '@/ui/tokens'
import type { Vec3 } from '../panel-model'
import { CONTROLLER, ROUGHNESS } from '../scene-style'
import { GlowMaterial } from './glow'
import { Halo } from './halo'
import type { PartProps } from './junction-box'

const [W, H, D] = CONTROLLER.size
const POSITION: Vec3 = CONTROLLER.position
const DOT: Vec3 = [POSITION[0] + W / 2 - 0.05, POSITION[1], POSITION[2] + D / 2 + 0.004]

/** The ESP32 box on the front top left of the frame: lights when the board is offline. */
export function Controller({ glow, halo, reducedMotion }: PartProps) {
  return (
    <group>
      <mesh position={POSITION}>
        <boxGeometry args={[W, H, D]} />
        <GlowMaterial color={colors.surfaceRaised} glow={glow} reducedMotion={reducedMotion} />
      </mesh>
      <mesh position={DOT} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.022, 0.022, 0.008, 16]} />
        <meshStandardMaterial color={colors.brand} roughness={ROUGHNESS} toneMapped={false} />
      </mesh>
      <Halo
        texture={halo}
        glow={glow}
        position={POSITION}
        size={[W, H]}
        reducedMotion={reducedMotion}
      />
    </group>
  )
}
