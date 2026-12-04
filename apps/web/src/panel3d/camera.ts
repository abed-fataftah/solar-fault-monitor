// The 3D panel camera as pure functions (spec 0007, Controls and camera):
// the home view, a view per part, the rotate buttons, and the tween that swings
// the camera around its target instead of through the panel.
import type { PanelPart } from '@/ui/fault-part'
import type { Vec3 } from './panel-model'

export type View = { readonly position: Vec3; readonly target: Vec3 }

/** Orbit limits, shared by the controls and the tween. */
export const MIN_DISTANCE = 2.2
export const MAX_DISTANCE = 5.5
export const MIN_POLAR = 0.2 * Math.PI
/** Never below the horizon. */
export const MAX_POLAR = 0.5 * Math.PI

export const FIELD_OF_VIEW = 40

export const HOME_VIEW: View = { position: [0, 0.35, 3.4], target: [0, 0, 0] }

/** The view that shows each part. Exhaustive: a new part fails to compile here. */
export const viewFor = (part: PanelPart): View => {
  switch (part) {
    case 'junction_box':
      return { position: [1.0, 0.8, -3.0], target: [0, 0.35, 0] }
    case 'wiring':
      return { position: [1.4, -0.5, 2.8], target: [0.7, -0.6, 0] }
    case 'cells_shaded':
      return { position: [0.6, 0.2, 2.9], target: [0.5, -0.2, 0] }
    case 'controller':
      return { position: [-0.6, 0.6, 2.8], target: [-0.8, 0.7, 0] }
    case 'cells_all':
      return HOME_VIEW
    default:
      return part satisfies never
  }
}

/** Radius, polar angle from +y, and azimuth (`atan2(x, z)`, growing counterclockwise seen from above). */
type Spherical = { readonly radius: number; readonly polar: number; readonly azimuth: number }

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

export const distance = (a: Vec3, b: Vec3): number => Math.hypot(...sub(a, b))

const toSpherical = ([x, y, z]: Vec3): Spherical => {
  const radius = Math.hypot(x, y, z)
  return {
    radius,
    polar: radius === 0 ? 0 : Math.acos(clamp(y / radius, -1, 1)),
    azimuth: Math.atan2(x, z),
  }
}

const fromSpherical = ({ radius, polar, azimuth }: Spherical): Vec3 => [
  radius * Math.sin(polar) * Math.sin(azimuth),
  radius * Math.cos(polar),
  radius * Math.sin(polar) * Math.cos(azimuth),
]

/**
 * Turns the camera `deltaRad` around the target's vertical axis, keeping its
 * distance and height. Positive is counterclockwise seen from above (+y):
 * "Rotate left" passes −π/4, which brings the panel's physical left toward you.
 */
export const rotateView = (view: View, deltaRad: number): View => {
  const s = toSpherical(sub(view.position, view.target))
  return {
    target: view.target,
    position: add(view.target, fromSpherical({ ...s, azimuth: s.azimuth + deltaRad })),
  }
}

/** The signed shorter arc from `from` to `to`, in (−π, π]. */
const shortestArc = (from: number, to: number): number => {
  const turn = 2 * Math.PI
  const d = (((to - from) % turn) + turn) % turn
  return d > Math.PI ? d - turn : d
}

/**
 * The view at progress `t` (0 to 1) of a move from `a` to `b`. The target
 * moves in a straight line; the camera moves in spherical coordinates around
 * it (azimuth by the shorter arc, polar and radius linearly), so it never cuts
 * through the panel and stays at least `MIN_DISTANCE` away. The polar angle is
 * held inside the orbit limits, so the controls never snap after a move.
 */
export const lerpView = (a: View, b: View, t: number): View => {
  const sa = toSpherical(sub(a.position, a.target))
  const sb = toSpherical(sub(b.position, b.target))
  const target: Vec3 = [
    mix(a.target[0], b.target[0], t),
    mix(a.target[1], b.target[1], t),
    mix(a.target[2], b.target[2], t),
  ]
  const offset = fromSpherical({
    radius: clamp(mix(sa.radius, sb.radius, t), MIN_DISTANCE, MAX_DISTANCE),
    polar: clamp(mix(sa.polar, sb.polar, t), MIN_POLAR, MAX_POLAR),
    azimuth: sa.azimuth + shortestArc(sa.azimuth, sb.azimuth) * t,
  })
  return { target, position: add(target, offset) }
}

/** One coordinate of a cubic bezier from (0, 0) to (1, 1) at parameter `s`. */
const bezierAt = (p1: number, p2: number, s: number): number =>
  3 * (1 - s) ** 2 * s * p1 + 3 * (1 - s) * s ** 2 * p2 + s ** 3

/**
 * A CSS style cubic bezier easing from its control points `[x1, y1, x2, y2]`:
 * returns progress for a time fraction. Solves x(s) = t by bisection, which is
 * exact enough for a camera and always converges.
 */
export const cubicBezier = (
  points: readonly [number, number, number, number],
): ((t: number) => number) => {
  const [x1, y1, x2, y2] = points
  return (t) => {
    if (t <= 0) return 0
    if (t >= 1) return 1
    const solve = (lo: number, hi: number, step: number): number => {
      const mid = (lo + hi) / 2
      if (step === 0) return mid
      return bezierAt(x1, x2, mid) < t ? solve(mid, hi, step - 1) : solve(lo, mid, step - 1)
    }
    return bezierAt(y1, y2, solve(0, 1, 30))
  }
}
