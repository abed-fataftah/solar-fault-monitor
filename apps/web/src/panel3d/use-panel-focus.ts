import type { FaultDto } from '@solar/shared'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { nextFocus, pickFocus } from './panel-model'

type FocusState = { readonly focusId: number | null; readonly focusSeq: number }

export type PanelFocus = FocusState & {
  /** Focus a fault and move the camera to it (a chip, "Show on 3D panel"). */
  readonly select: (id: number) => void
  /** Record a touch on the controls or the view buttons (the 10 000 ms guard). */
  readonly touch: () => void
}

/**
 * The focus a screen that shows the scene owns (spec 0007, Focus): the first
 * snapshot picks with `pickFocus` and moves the camera; every later change of
 * the open faults goes through `nextFocus`. `sorted` is `null` until the
 * snapshot exists. Every explicit request bumps `focusSeq`.
 */
export const usePanelFocus = (sorted: readonly FaultDto[] | null): PanelFocus => {
  const [state, setState] = useState<FocusState>({ focusId: null, focusSeq: 0 })
  const prevOpenIds = useRef<readonly number[] | null>(null)
  const lastTouchAt = useRef(0)

  const onOpenFaults = useEffectEvent((key: string | null) => {
    const faults = sorted
    if (key === null || faults === null) return
    const prev = prevOpenIds.current
    prevOpenIds.current = faults.map((fault) => fault.id)
    if (prev === null) {
      const focusId = pickFocus(faults, null)
      setState((s) => ({ focusId, focusSeq: focusId === null ? s.focusSeq : s.focusSeq + 1 }))
      return
    }
    const now = Date.now()
    const touchedAt = lastTouchAt.current
    setState((s) => {
      const next = nextFocus({
        prevOpenIds: prev,
        sorted: faults,
        focusId: s.focusId,
        lastTouchAt: touchedAt,
        now,
      })
      return { focusId: next.focusId, focusSeq: next.moveCamera ? s.focusSeq + 1 : s.focusSeq }
    })
  })

  // Keyed on the open ids, so a new reading alone changes nothing.
  const openKey = sorted === null ? null : sorted.map((fault) => fault.id).join()
  useEffect(() => onOpenFaults(openKey), [openKey])

  const select = useCallback(
    (id: number) => setState((s) => ({ focusId: id, focusSeq: s.focusSeq + 1 })),
    [],
  )
  const touch = useCallback(() => {
    lastTouchAt.current = Date.now()
  }, [])

  return { ...state, select, touch }
}
