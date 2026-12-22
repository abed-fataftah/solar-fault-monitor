// The 3D panel as pure functions (spec 0007): which part glows in which colour,
// what each pinned label shows, and which fault has focus. No React, no three.
import type { FaultDto, LiveSnapshot, Severity } from '@solar/shared'
import { liveView, type LinkState, type TileView } from '@/live/live-model'
import { faultPart, type PanelPart } from '@/ui/fault-part'
import type { Metric } from '@/ui/value-tile'

export type Vec3 = readonly [number, number, number]

/** The parts that glow as one mesh (the cells glow one by one, see `cellGlows`). */
export type SinglePart = Extract<PanelPart, 'junction_box' | 'wiring' | 'controller'>

export type PartGlows = Readonly<Record<SinglePart, Severity | null>>

/** Critical beats warning; `null` means no glow. */
export const worseSeverity = (a: Severity | null, b: Severity | null): Severity | null =>
  a === 'critical' || b === 'critical' ? 'critical' : (a ?? b)

const worstFor = (openFaults: readonly FaultDto[], part: PanelPart): Severity | null =>
  openFaults
    .filter((fault) => faultPart(fault.type) === part)
    .reduce<Severity | null>((worst, fault) => worseSeverity(worst, fault.severity), null)

/** The worst severity of the open faults on each single part, else `null`. */
export const partGlows = (openFaults: readonly FaultDto[]): PartGlows => ({
  junction_box: worstFor(openFaults, 'junction_box'),
  wiring: worstFor(openFaults, 'wiring'),
  controller: worstFor(openFaults, 'controller'),
})

export const CELL_COLUMNS = 4
export const CELL_ROWS = 3

/** Cell `index` is `row * 4 + column`; row 0 is the top, column 0 the physical left. */
export const cellAt = (index: number): { readonly column: number; readonly row: number } => ({
  column: index % CELL_COLUMNS,
  row: Math.floor(index / CELL_COLUMNS),
})

/** The shaded block: columns 2 and 3, rows 1 and 2 (bottom right, as in `PanelThumb`). */
export const isShadedCell = (index: number): boolean => {
  const { column, row } = cellAt(index)
  return column >= 2 && row >= 1
}

/** Each of the 12 cells: the worst of `cells_all` and, if shaded, `cells_shaded`. */
export const cellGlows = (openFaults: readonly FaultDto[]): readonly (Severity | null)[] => {
  const all = worstFor(openFaults, 'cells_all')
  const shaded = worstFor(openFaults, 'cells_shaded')
  return Array.from({ length: CELL_COLUMNS * CELL_ROWS }, (_, index) =>
    isShadedCell(index) ? worseSeverity(all, shaded) : all,
  )
}

/** Where each live number floats, in panel space (before the panel's lean). */
export const LABEL_ANCHORS: Readonly<Record<Metric, Vec3>> = {
  temperature: [0, 0.62, 0.06],
  light: [-0.5, 0.1, 0.06],
  // One row under the panel, far enough apart that the chips never overlap on a phone.
  voltage: [0, -0.7, 0.06],
  current: [0.8, -0.7, 0.06],
  wattage: [-0.8, -0.7, 0.06],
}

export type LabelView = TileView & { readonly anchor: Vec3 }

export type PanelViewModel = {
  readonly parts: PartGlows
  readonly cells: readonly (Severity | null)[]
  /** Empty until the first reading: no label renders while the tiles are loading. */
  readonly labels: readonly LabelView[]
  /** The open faults, critical first, then newest (`sortFaults`). */
  readonly faults: readonly FaultDto[]
  readonly focus: FaultDto | null
}

/**
 * Everything the scene shows. Labels are the Live tiles (`liveView`), so the
 * two screens never disagree; part glows follow the open faults even while
 * the labels are stale.
 */
export const panelView = (
  snapshot: LiveSnapshot | undefined,
  link: LinkState,
  focusId: number | null,
): PanelViewModel => {
  const view = liveView(snapshot, link)
  const openFaults = snapshot?.openFaults ?? []
  return {
    parts: partGlows(openFaults),
    cells: cellGlows(openFaults),
    labels: view.tiles
      .filter((tile) => tile.state !== 'loading')
      .map((tile) => ({ ...tile, anchor: LABEL_ANCHORS[tile.metric] })),
    faults: view.faults,
    focus: view.faults.find((fault) => fault.id === focusId) ?? null,
  }
}

/** The requested fault when it is open, else the first in `sortFaults` order, else `null`. */
export const pickFocus = (sorted: readonly FaultDto[], requestedId: number | null): number | null =>
  sorted.find((fault) => fault.id === requestedId)?.id ?? sorted[0]?.id ?? null

/** No automatic camera move within this long of a touch on the controls. */
export const TOUCH_GUARD_MS = 10_000

export type FocusChange = { readonly focusId: number | null; readonly moveCamera: boolean }

/** How focus follows a later change of the open faults (spec 0007, Focus). */
export const nextFocus = ({
  prevOpenIds,
  sorted,
  focusId,
  lastTouchAt,
  now,
}: {
  readonly prevOpenIds: readonly number[]
  readonly sorted: readonly FaultDto[]
  readonly focusId: number | null
  readonly lastTouchAt: number
  readonly now: number
}): FocusChange => {
  const fresh = sorted.filter((fault) => !prevOpenIds.includes(fault.id))
  const newest = fresh.reduce<FaultDto | null>(
    (best, fault) =>
      best === null || Date.parse(fault.openedAt) > Date.parse(best.openedAt) ? fault : best,
    null,
  )
  if (newest !== null) {
    return { focusId: newest.id, moveCamera: now - lastTouchAt >= TOUCH_GUARD_MS }
  }
  if (focusId !== null && !sorted.some((fault) => fault.id === focusId)) {
    return { focusId: sorted[0]?.id ?? null, moveCamera: false }
  }
  return { focusId, moveCamera: false }
}
