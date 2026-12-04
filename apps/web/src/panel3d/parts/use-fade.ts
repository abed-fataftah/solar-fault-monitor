import type { Severity } from '@solar/shared'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { durations, easings } from '@/ui/motion'
import { cubicBezier } from '../camera'

const EASE_ON = cubicBezier(easings.enter)
const EASE_OFF = cubicBezier(easings.standard)

type Fade = { readonly from: number; readonly to: number; readonly start: number }

/**
 * Fades one number on a three object (emissive intensity, halo opacity) to
 * `target` over `durations.slow1`: the `enter` easing on the way up,
 * `standard` back down, at once under reduced motion. It invalidates the
 * demand loop only while it moves, so a still glow draws no frames.
 */
export function useFade<T>(
  ref: RefObject<T | null>,
  target: number,
  reducedMotion: boolean,
  write: (object: T, value: number) => void,
) {
  const invalidate = useThree((state) => state.invalidate)
  const current = useRef(0)
  const fade = useRef<Fade | null>(null)

  useEffect(() => {
    const object = ref.current
    if (object === null) return
    if (reducedMotion) {
      fade.current = null
      current.current = target
      write(object, target)
    } else {
      fade.current = { from: current.current, to: target, start: performance.now() }
    }
    invalidate()
  }, [ref, target, reducedMotion, write, invalidate])

  useFrame(() => {
    const active = fade.current
    const object = ref.current
    if (active === null || object === null) return
    const t = Math.min(1, (performance.now() - active.start) / durations.slow1)
    const ease = active.to >= active.from ? EASE_ON : EASE_OFF
    current.current = active.from + (active.to - active.from) * ease(t)
    write(object, current.current)
    if (t >= 1) fade.current = null
    else invalidate()
  })
}

/**
 * The last severity a part glowed in, so the colour stays while the glow fades
 * back to calm after the fault clears.
 */
export const useShownSeverity = (glow: Severity | null): Severity | null => {
  const [shown, setShown] = useState(glow)
  if (glow !== null && glow !== shown) setShown(glow)
  return glow ?? shown
}
