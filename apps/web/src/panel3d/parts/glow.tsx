import type { Severity } from '@solar/shared'
import { useRef } from 'react'
import type { MeshStandardMaterial } from 'three'
import { EMISSIVE_ON, GLOW_COLOR, ROUGHNESS } from '../scene-style'
import { useFade, useShownSeverity } from './use-fade'

const writeEmissive = (material: MeshStandardMaterial, value: number): void => {
  material.emissiveIntensity = value
}

export type GlowMaterialProps = {
  readonly color: string
  readonly glow: Severity | null
  readonly reducedMotion: boolean
  readonly metalness?: number
}

/**
 * A matte part material whose emissive glow follows its fault (design.md, 3D
 * scene style). Tone mapping is off so the glow keeps its token colour.
 */
export function GlowMaterial({ color, glow, reducedMotion, metalness = 0 }: GlowMaterialProps) {
  const ref = useRef<MeshStandardMaterial>(null)
  const shown = useShownSeverity(glow)
  useFade(ref, glow === null ? 0 : EMISSIVE_ON, reducedMotion, writeEmissive)
  return (
    <meshStandardMaterial
      ref={ref}
      color={color}
      roughness={ROUGHNESS}
      metalness={metalness}
      emissive={shown === null ? color : GLOW_COLOR[shown]}
      emissiveIntensity={0}
      toneMapped={false}
    />
  )
}
