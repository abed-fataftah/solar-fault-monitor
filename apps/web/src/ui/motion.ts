// Code mirror of the motion tokens in theme.css (spec 0004, AC-4), for code
// that animates outside CSS (the 3D camera tween, the glow fade in the scene).

/** Durations in ms. */
export const durations = {
  fast2: 110,
  mod1: 150,
  mod2: 240,
  slow1: 400,
  slow2: 700,
} as const

type Bezier = readonly [number, number, number, number]

/** Cubic bezier control points. */
export const easings = {
  standard: [0.2, 0, 0.38, 0.9],
  enter: [0, 0, 0.38, 0.9],
  exit: [0.2, 0, 1, 0.9],
} as const satisfies Record<string, Bezier>

/** True when the person asked the system for less motion. */
export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
