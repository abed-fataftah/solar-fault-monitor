// The Live screen as pure functions (spec 0006): how a stream event changes the
// snapshot, and what the badges, status line and tiles show for a snapshot.
import {
  faultSpec,
  type FaultDto,
  type FaultMetric,
  type LiveSnapshot,
  type MetricUnit,
  type ReadingDto,
  type Severity,
  type SseEvent,
} from '@solar/shared'
import type { Metric, TileState } from '@/ui/value-tile'

/** Writes one stream event into the snapshot the screen reads. Never mutates. */
export const applyLiveEvent = (snapshot: LiveSnapshot, event: SseEvent): LiveSnapshot => {
  switch (event.event) {
    case 'reading': {
      const current = snapshot.reading
      // The stream has no replay, but a refetch can land after a newer event.
      if (current !== null && current.id >= event.data.id) return snapshot
      return {
        ...snapshot,
        reading: event.data,
        board: { ...snapshot.board, lastSeenAt: event.data.receivedAt },
      }
    }
    case 'fault': {
      const others = snapshot.openFaults.filter((fault) => fault.id !== event.data.id)
      return {
        ...snapshot,
        openFaults: event.data.clearedAt === null ? [event.data, ...others] : others,
      }
    }
    case 'board':
      return { ...snapshot, board: event.data }
    case 'ping':
    // The limits you set live in their own `['limits']` query, not the snapshot (spec 0014).
    case 'limits':
      return snapshot
    default:
      return event satisfies never
  }
}

/** The phone's own stream (spec 0006, Link state). */
export type LinkState = 'connecting' | 'open' | 'reconnecting'

/** What happened to the stream: it opened, it errored, or it went quiet for 45 s. */
export type LinkSignal = 'open' | 'error' | 'silent'

/** Silence longer than this (two missed pings and change) means the link is dead. */
export const STREAM_SILENT_MS = 45_000

/** The Link state table: the first connect stays `connecting` until it opens. */
export const nextLink = (link: LinkState, signal: LinkSignal): LinkState => {
  switch (signal) {
    case 'open':
      return 'open'
    case 'error':
    case 'silent':
      return link === 'connecting' ? 'connecting' : 'reconnecting'
    default:
      return signal satisfies never
  }
}

export type MainBadge =
  | { readonly kind: 'connecting' }
  | { readonly kind: 'reconnecting' }
  | { readonly kind: 'online' }
  | { readonly kind: 'offline'; readonly since: string }

export type StatusLine =
  | { readonly kind: 'loading' }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'fault'; readonly fault: FaultDto }
  | { readonly kind: 'faults'; readonly count: number }
  | { readonly kind: 'allNormal' }

export type TileView = {
  readonly metric: Metric
  readonly unit: MetricUnit
  readonly value: number | null
  readonly state: TileState
  readonly severity?: Severity
  readonly staleAt?: string
  readonly hero: boolean
}

export type LiveView = {
  readonly main: MainBadge
  /** Shown beside the main badge only while it says online; demo wins over night. */
  readonly extra: 'night' | 'demo' | null
  readonly status: StatusLine
  /** Open faults, critical first, then newest. */
  readonly faults: readonly FaultDto[]
  readonly tiles: readonly TileView[]
}

const TILES: readonly {
  readonly metric: Metric
  readonly unit: MetricUnit
  readonly value: (r: ReadingDto) => number
}[] = [
  { metric: 'wattage', unit: 'W', value: (r) => r.wattageW },
  { metric: 'voltage', unit: 'V', value: (r) => r.voltageV },
  { metric: 'current', unit: 'A', value: (r) => r.currentA },
  { metric: 'temperature', unit: '°C', value: (r) => r.tempC },
  { metric: 'light', unit: '%', value: (r) => r.lightPct },
]

/** The tile a fault's metric lights, or null (offline has no tile). Exhaustive. */
export const tileForMetric = (metric: FaultMetric): Metric | null => {
  switch (metric) {
    case 'temp_c':
      return 'temperature'
    case 'wattage':
      return 'wattage'
    case 'voltage_v':
      return 'voltage'
    case 'light_pct':
      return 'light'
    case 'offline_s':
      return null
    default:
      return metric satisfies never
  }
}

const SEVERITY_ORDER: Readonly<Record<Severity, number>> = { critical: 0, warning: 1 }

export const sortFaults = (faults: readonly FaultDto[]): readonly FaultDto[] =>
  faults.toSorted(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      Date.parse(b.openedAt) - Date.parse(a.openedAt),
  )

const mainBadge = (snapshot: LiveSnapshot, link: LinkState): MainBadge => {
  if (link === 'connecting') return { kind: 'connecting' }
  // While the link is down the phone cannot know the board's state.
  if (link === 'reconnecting') return { kind: 'reconnecting' }
  const { online, lastSeenAt } = snapshot.board
  if (online) return { kind: 'online' }
  // No reading has ever arrived: nothing to be offline from yet.
  return lastSeenAt === null ? { kind: 'connecting' } : { kind: 'offline', since: lastSeenAt }
}

const statusLine = (snapshot: LiveSnapshot, faults: readonly FaultDto[]): StatusLine => {
  if (snapshot.reading === null) return { kind: 'waiting' }
  const offline = faults.find((fault) => fault.type === 'offline')
  if (offline !== undefined) return { kind: 'fault', fault: offline }
  const [only] = faults
  if (only !== undefined && faults.length === 1) return { kind: 'fault', fault: only }
  if (faults.length > 1) return { kind: 'faults', count: faults.length }
  return { kind: 'allNormal' }
}

const tiles = (
  snapshot: LiveSnapshot,
  faults: readonly FaultDto[],
  link: LinkState,
): readonly TileView[] => {
  const { reading, board } = snapshot
  return TILES.map(({ metric, unit, value }): TileView => {
    const hero = metric === 'wattage'
    if (reading === null) return { metric, unit, value: null, state: 'loading', hero }
    const shown = value(reading)
    // Old numbers, from a silent board or a dead link: stale wins over the fault glow.
    if (link === 'reconnecting' || !board.online) {
      return { metric, unit, value: shown, state: 'stale', staleAt: reading.receivedAt, hero }
    }
    const fault = faults.find((f) => tileForMetric(faultSpec(f.type).metric) === metric)
    return fault === undefined
      ? { metric, unit, value: shown, state: 'normal', hero }
      : { metric, unit, value: shown, state: 'fault', severity: fault.severity, hero }
  })
}

/** Everything the Live screen shows; `undefined` means no snapshot yet. */
export const liveView = (snapshot: LiveSnapshot | undefined, link: LinkState): LiveView => {
  if (snapshot === undefined) {
    return {
      main: { kind: 'connecting' },
      extra: null,
      status: { kind: 'loading' },
      faults: [],
      tiles: TILES.map(({ metric, unit }) => ({
        metric,
        unit,
        value: null,
        state: 'loading',
        hero: metric === 'wattage',
      })),
    }
  }
  const faults = sortFaults(snapshot.openFaults)
  const { demo, dark } = snapshot.board
  const main = mainBadge(snapshot, link)
  return {
    main,
    extra: main.kind !== 'online' ? null : demo ? 'demo' : dark ? 'night' : null,
    // While Reconnecting the line keeps the last snapshot's; the badge warns.
    status: statusLine(snapshot, faults),
    faults,
    tiles: tiles(snapshot, faults, link),
  }
}

/** Whole seconds since `since`, never negative (the badge counts up). */
export const secondsSince = (since: string, now: number): number =>
  Math.max(0, Math.floor((now - Date.parse(since)) / 1000))
