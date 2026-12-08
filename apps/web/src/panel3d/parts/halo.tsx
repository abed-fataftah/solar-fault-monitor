import type { Severity } from '@solar/shared'
import { Billboard } from '@react-three/drei'
import { useRef } from 'react'
import { AdditiveBlending, type CanvasTexture, type MeshBasicMaterial } from 'three'
import type { Vec3 } from '../panel-model'
import { GLOW_COLOR, HALO_OPACITY, HALO_SCALE } from '../scene-style'
import { useFade, useShownSeverity } from './use-fade'

const writeOpacity = (material: MeshBasicMaterial, value: number): void => {
  material.opacity = value
}

export type HaloProps = {
  readonly texture: CanvasTexture
  readonly glow: Severity | null
  readonly position: Vec3
  /** The lit part's width and height; the halo is about 1.6 times its larger side. */
  readonly size: readonly [number, number]
  readonly reducedMotion: boolean
}

/** An additive plane that always faces the camera, so a glow reads from any angle. */
export function Halo({ texture, glow, position, size, reducedMotion }: HaloProps) {
  const ref = useRef<MeshBasicMaterial>(null)
  const shown = useShownSeverity(glow)
  useFade(ref, glow === null ? 0 : HALO_OPACITY, reducedMotion, writeOpacity)
  const side = HALO_SCALE * Math.max(...size)
  return (
    <Billboard position={position}>
      <mesh scale={[side, side, 1]}>
        <planeGeometry />
        <meshBasicMaterial
          ref={ref}
          map={texture}
          color={shown === null ? 'white' : GLOW_COLOR[shown]}
          transparent
          opacity={0}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </Billboard>
  )
}
