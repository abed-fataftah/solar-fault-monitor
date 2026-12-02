import type { Severity } from '@solar/shared'
import type { CSSProperties } from 'react'
import { cn } from './cn'
import type { PanelPart } from './fault-part'

// The 72 × 56 panel drawing from the canvas. Physical, like the 3D scene: it is
// never mirrored in Arabic, so parts keep fixed positions.
const VIEW_W = 72
const VIEW_H = 56

type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const PART_BOX: Readonly<Record<PanelPart, Box>> = {
  junction_box: { x: 27, y: 0, w: 18, h: 12 },
  cells_shaded: { x: 38, y: 24, w: 32, h: 30 },
  cells_all: { x: 2, y: 8, w: 68, h: 46 },
  wiring: { x: 60, y: 46, w: 10, h: 10 },
  controller: { x: 2, y: 0, w: 14, h: 8 },
}

const pct = (value: number, total: number): string => `${(value / total) * 100}%`

const PART_GLOW: Readonly<Record<Severity, string>> = {
  critical: 'var(--glow-part-critical)',
  warning: 'var(--glow-part-warning)',
}

const partStyle = (box: Box, severity: Severity | undefined): CSSProperties => ({
  left: pct(box.x, VIEW_W),
  top: pct(box.y, VIEW_H),
  width: pct(box.w, VIEW_W),
  height: pct(box.h, VIEW_H),
  boxShadow: severity === undefined ? undefined : PART_GLOW[severity],
})

export type PanelThumbProps = {
  /** The lit part, from `faultPart`. `null` draws a calm panel. */
  readonly part: PanelPart | null
  /** Glow colour; without it the part is drawn calm (a cleared fault). */
  readonly severity?: Severity
  /** 92 × 72 on the Live screen; 72 × 56 elsewhere. */
  readonly large?: boolean
}

export function PanelThumb({ part, severity, large = false }: PanelThumbProps) {
  return (
    <div
      aria-hidden="true"
      dir="ltr"
      className={cn('relative shrink-0', large ? 'h-[72px] w-[92px]' : 'h-14 w-[72px]')}
    >
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="size-full">
        <rect x="2" y="8" width="68" height="46" rx="5" className="fill-cell" />
        <path
          d="M19 8v46M36 8v46M53 8v46M2 23h68M2 39h68"
          className="stroke-cell-line"
          strokeWidth="1.2"
        />
      </svg>
      {part !== null && (
        <span
          className={cn(
            'absolute rounded-part transition-colors duration-(--motion-clear)',
            severity === 'critical' && 'animate-glow-on bg-glow-critical',
            severity === 'warning' && 'animate-glow-on bg-part-warning',
            severity === undefined && 'bg-cell-line',
          )}
          style={partStyle(PART_BOX[part], severity)}
        />
      )}
    </div>
  )
}
