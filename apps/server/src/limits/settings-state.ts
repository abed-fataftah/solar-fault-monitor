// The server's in memory copy of the settings the app can change (spec 0014,
// "The server keeps the settings in memory"). Loaded once at boot, replaced
// only after a save is committed. The one edge that holds this state: every
// reading needs the set limits, and reading them from Neon once a second
// would waste queries. `retention_days` is not held here.
import { roundBoardLimits, type BoardLimits, type LimitsView } from '@solar/shared'

export type Settings = {
  /** Rounded to `LIMIT_DECIMALS`; null until limits are first saved from the app. */
  readonly set: BoardLimits | null
  readonly offlineAfterS: number
  readonly updatedAt: Date | null
}

export type SettingsState = {
  readonly get: () => Settings
  readonly replace: (next: Settings) => void
}

/** A settings row as stored: the three limit columns are null together or set together. */
export type SettingsRowValues = {
  readonly overheatC: number | null
  readonly lowOutputW: number | null
  readonly shadingPct: number | null
  readonly offlineAfterS: number
  readonly updatedAt: Date | null
}

/** Row to settings, rounding the `real` columns (2.55 reads back as 2.5499999). */
export const settingsFromRow = (row: SettingsRowValues): Settings => ({
  set:
    row.overheatC === null || row.lowOutputW === null || row.shadingPct === null
      ? null
      : roundBoardLimits({ ot: row.overheatC, lo: row.lowOutputW, sh: row.shadingPct }),
  offlineAfterS: row.offlineAfterS,
  updatedAt: row.updatedAt,
})

export const toLimitsView = (settings: Settings): LimitsView => ({
  set: settings.set,
  offlineAfterS: settings.offlineAfterS,
  updatedAt: settings.updatedAt === null ? null : settings.updatedAt.toISOString(),
})

export const createSettingsState = (initial: Settings): SettingsState => {
  const state: { current: Settings } = { current: initial }
  return {
    get: () => state.current,
    replace: (next) => {
      state.current = next
    },
  }
}
