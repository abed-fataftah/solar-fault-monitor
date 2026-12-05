// The remembered chart range (spec 0013, AC-4). Storage is passed in, so
// these stay plain and testable.
import { ChartRangeSchema, type ChartRange } from '@solar/shared'

export const RANGE_KEY = 'solar.charts.range'
export const DEFAULT_RANGE: ChartRange = '1h'

/** The saved range; a missing, unknown or unreadable value means `1h`. */
export const readRange = (storage: Pick<Storage, 'getItem'> | null): ChartRange => {
  try {
    const parsed = ChartRangeSchema.safeParse(storage?.getItem(RANGE_KEY))
    return parsed.success ? parsed.data : DEFAULT_RANGE
  } catch {
    return DEFAULT_RANGE
  }
}

/** Remembers the range; a refused write only means it is not remembered. */
export const writeRange = (range: ChartRange, storage: Pick<Storage, 'setItem'> | null): void => {
  try {
    storage?.setItem(RANGE_KEY, range)
  } catch {
    // Safari private mode: the picker still works for this visit.
  }
}
