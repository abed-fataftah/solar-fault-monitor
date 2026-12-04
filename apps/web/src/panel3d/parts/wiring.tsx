import { useMemo } from 'react'
import { CatmullRomCurve3, Vector3 } from 'three'
import { colors } from '@/ui/tokens'
import type { Vec3 } from '../panel-model'
import { JUNCTION_BOX, WIRE_RADIUS } from '../scene-style'
import { GlowMaterial } from './glow'
import { Halo } from './halo'
import type { PartProps } from './junction-box'

// Two cables from the junction box down the back, round the bottom right
// corner, ending just below the frame where the thumbnail draws them.
const CABLES: readonly (readonly Vec3[])[] = [0, 0.08].map((dx) => [
  [0.05 + dx, JUNCTION_BOX.y - 0.1, -0.07],
  [0.4 + dx, 0, -0.1],
  [0.78 + dx, -0.55, -0.1],
  [0.82 + dx, -0.8, -0.05],
  [0.82 + dx, -0.95, 0.03],
])

const SEGMENTS = 48
const SIDES = 8

/** Where the cables leave the panel, for the halo. */
const CABLE_EXIT: Vec3 = [0.86, -0.82, 0.02]

/** The cables: light for a cut panel. */
export function Wiring({ glow, halo, reducedMotion }: PartProps) {
  const curves = useMemo(
    () => CABLES.map((points) => new CatmullRomCurve3(points.map((p) => new Vector3(...p)))),
    [],
  )
  return (
    <group>
      {curves.map((curve, index) => (
        <mesh key={index}>
          <tubeGeometry args={[curve, SEGMENTS, WIRE_RADIUS, SIDES, false]} />
          <GlowMaterial color={colors.textSubtle} glow={glow} reducedMotion={reducedMotion} />
        </mesh>
      ))}
      <Halo
        texture={halo}
        glow={glow}
        position={CABLE_EXIT}
        size={[0.3, 0.35]}
        reducedMotion={reducedMotion}
      />
    </group>
  )
}
