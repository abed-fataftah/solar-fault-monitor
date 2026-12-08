import { describe, expect, it } from 'vitest'
import type { PanelPart } from '@/ui/fault-part'
import { easings } from '@/ui/motion'
import {
  cubicBezier,
  distance,
  HOME_VIEW,
  lerpView,
  MAX_POLAR,
  MIN_DISTANCE,
  MIN_POLAR,
  rotateView,
  viewFor,
} from './camera'

const PARTS: readonly PanelPart[] = [
  'junction_box',
  'cells_shaded',
  'cells_all',
  'wiring',
  'controller',
]

const STEPS = Array.from({ length: 101 }, (_, i) => i / 100)

describe('cubicBezier (AC-5)', () => {
  const ease = cubicBezier(easings.standard)

  it('gives 0 at 0 and 1 at 1', () => {
    expect(ease(0)).toBe(0)
    expect(ease(1)).toBe(1)
  })

  it('stays monotonic', () => {
    const values = STEPS.map(ease)
    values.slice(1).forEach((value, i) => expect(value).toBeGreaterThanOrEqual(values[i] ?? 0))
  })

  it('matches the linear curve for linear control points', () => {
    expect(cubicBezier([0, 0, 1, 1])(0.3)).toBeCloseTo(0.3, 5)
  })
})

describe('rotateView (AC-5)', () => {
  it('keeps the distance to the target and the height', () => {
    const turned = rotateView(HOME_VIEW, Math.PI / 4)
    expect(distance(turned.position, turned.target)).toBeCloseTo(
      distance(HOME_VIEW.position, HOME_VIEW.target),
      10,
    )
    expect(turned.position[1]).toBeCloseTo(HOME_VIEW.position[1], 10)
    expect(turned.target).toEqual(HOME_VIEW.target)
  })

  it('turns counterclockwise seen from above for a positive delta', () => {
    // From the front (+z), counterclockwise seen from +y moves the camera toward +x.
    const turned = rotateView(HOME_VIEW, Math.PI / 4)
    expect(turned.position[0]).toBeGreaterThan(0)
    expect(turned.position[2]).toBeLessThan(HOME_VIEW.position[2])
    // "Rotate left" (−π/4) brings the panel's physical left (−x) toward you.
    expect(rotateView(HOME_VIEW, -Math.PI / 4).position[0]).toBeLessThan(0)
  })
})

describe('viewFor (AC-6)', () => {
  it('has a view for every part, inside the orbit limits', () => {
    for (const part of PARTS) {
      const view = viewFor(part)
      expect(distance(view.position, view.target)).toBeGreaterThanOrEqual(MIN_DISTANCE)
    }
  })

  it('looks at the junction box from behind the panel', () => {
    expect(viewFor('junction_box').position[2]).toBeLessThan(0)
  })
})

describe('lerpView (AC-5, AC-6)', () => {
  it('starts at the first view and ends at the second', () => {
    const to = viewFor('wiring')
    const end = lerpView(HOME_VIEW, to, 1)
    end.position.forEach((value, i) => expect(value).toBeCloseTo(to.position[i] ?? 0, 10))
    lerpView(HOME_VIEW, to, 0).position.forEach((value, i) =>
      expect(value).toBeCloseTo(HOME_VIEW.position[i] ?? 0, 10),
    )
  })

  it.each(PARTS)('from home to %s stays at least minDistance from the target', (part) => {
    for (const t of STEPS) {
      const view = lerpView(HOME_VIEW, viewFor(part), t)
      expect(distance(view.position, view.target)).toBeGreaterThanOrEqual(MIN_DISTANCE - 1e-9)
    }
  })

  it('swings round the side to the back instead of through the panel', () => {
    const mid = lerpView(HOME_VIEW, viewFor('junction_box'), 0.5)
    // Halfway the camera is off to the side, far from the panel plane's centre.
    expect(Math.abs(mid.position[0])).toBeGreaterThan(MIN_DISTANCE)
  })

  it('keeps the camera between the polar limits (never below the horizon)', () => {
    for (const part of PARTS) {
      for (const t of STEPS) {
        const { position, target } = lerpView(HOME_VIEW, viewFor(part), t)
        const polar = Math.acos((position[1] - target[1]) / distance(position, target))
        expect(polar).toBeGreaterThanOrEqual(MIN_POLAR - 1e-9)
        expect(polar).toBeLessThanOrEqual(MAX_POLAR + 1e-9)
      }
    }
  })
})
