// Pure helpers of the History screen (spec 0010, AC-3, AC-4, AC-7). Every
// date uses the phone's own clock and time zone; `now` is always a parameter.
import type { FaultDto, FaultPage } from '@solar/shared'
import { formatClock, formatShortDate } from '@/ui/format'

/** All loaded pages as one list, newest first, with any repeated id dropped. */
export const flattenPages = (pages: readonly FaultPage[]): readonly FaultDto[] => {
  const seen = new Set<number>()
  return pages.flatMap((page) =>
    page.items.filter((fault) => {
      if (seen.has(fault.id)) return false
      seen.add(fault.id)
      return true
    }),
  )
}

const sameLocalDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

export type DayGroup = {
  /** `openedAt` of the group's first fault; its local day names the group. */
  readonly day: string
  readonly faults: readonly FaultDto[]
}

/** Runs of neighbouring faults that opened on the same local day. */
export const groupByDay = (faults: readonly FaultDto[]): readonly DayGroup[] =>
  faults.reduce<readonly DayGroup[]>((groups, fault) => {
    const last = groups.at(-1)
    return last !== undefined && sameLocalDay(new Date(last.day), new Date(fault.openedAt))
      ? [...groups.slice(0, -1), { ...last, faults: [...last.faults, fault] }]
      : [...groups, { day: fault.openedAt, faults: [fault] }]
  }, [])

export type DayLabel =
  | { readonly kind: 'today' }
  | { readonly kind: 'yesterday' }
  | { readonly kind: 'date'; readonly text: string }

/** "Today", "Yesterday", else the date (`2 Dec 2026`). */
export const dayLabel = (day: string, now: Date, language: string): DayLabel => {
  const date = new Date(day)
  if (sameLocalDay(date, now)) return { kind: 'today' }
  // One calendar day back, safe across a daylight saving change.
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (sameLocalDay(date, yesterday)) return { kind: 'yesterday' }
  return { kind: 'date', text: formatShortDate(day, language, true) }
}

export type HistoryMeta = {
  readonly started: string
  readonly end:
    | { readonly kind: 'ongoing' }
    | { readonly kind: 'cleared'; readonly time: string; readonly lastedMs: number }
}

/**
 * The pieces of a row's meta line. A clear on a later local day carries its
 * date (`3 Dec 00:14`), with the year only when it differs from the start's.
 */
export const historyMeta = (fault: FaultDto, language: string): HistoryMeta => {
  const started = formatClock(fault.openedAt)
  if (fault.clearedAt === null) return { started, end: { kind: 'ongoing' } }
  const opened = new Date(fault.openedAt)
  const cleared = new Date(fault.clearedAt)
  const clock = formatClock(fault.clearedAt)
  const time = sameLocalDay(opened, cleared)
    ? clock
    : `${formatShortDate(fault.clearedAt, language, cleared.getFullYear() !== opened.getFullYear())} ${clock}`
  return {
    started,
    end: { kind: 'cleared', time, lastedMs: cleared.getTime() - opened.getTime() },
  }
}
