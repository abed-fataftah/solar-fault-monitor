// Plain text helpers shared by the app's cards and the server's push text
// (spec 0005, "Push"). Pure: the server never runs i18next, so it fills the
// locale strings with these instead.

/** U+2068 FIRST STRONG ISOLATE and U+2069 POP DIRECTIONAL ISOLATE. */
export const ISOLATE_START = '⁨'
export const ISOLATE_END = '⁩'

/**
 * Fills `{{name}}` placeholders, then turns every `<bdi>` into a first strong
 * isolate, because notifications are plain text. `<bdi>` is the only tag in
 * the locale files. A placeholder with no value is left as it is.
 */
export const interpolate = (
  template: string,
  values: Readonly<Record<string, string | number>>,
): string =>
  template
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) =>
      Object.hasOwn(values, name) ? String(values[name]) : match,
    )
    .replaceAll('<bdi>', ISOLATE_START)
    .replaceAll('</bdi>', ISOLATE_END)

export type DurationParts = {
  readonly d?: number
  readonly h?: number
  readonly min?: number
  readonly s?: number
}

const DAY_HOURS = 24

/**
 * Splits a duration for the `time.*` keys: under 60 s seconds only, under an
 * hour floored minutes only, under a day hours and minutes, else days and
 * hours (minutes dropped). A zero second part is dropped (spec 0010, AC-11).
 */
export const durationParts = (ms: number): DurationParts => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  if (totalSeconds < 60) return { s: totalSeconds }
  const totalMinutes = Math.floor(totalSeconds / 60)
  if (totalMinutes < 60) return { min: totalMinutes }
  const totalHours = Math.floor(totalMinutes / 60)
  if (totalHours >= DAY_HOURS) {
    const d = Math.floor(totalHours / DAY_HOURS)
    const h = totalHours % DAY_HOURS
    return h === 0 ? { d } : { d, h }
  }
  const min = totalMinutes % 60
  return min === 0 ? { h: totalHours } : { h: totalHours, min }
}

/** The `time` strings of one locale file, each with a `{{count}}` placeholder. */
export type TimeStrings = {
  readonly d: string
  readonly h: string
  readonly min: string
  readonly s: string
}

/** `3 min`, `1 h 25 min`, `2 d 3 h`, `42 s`: the "Lasted" duration on cards, pushes and History. */
export const formatDuration = (ms: number, strings: TimeStrings): string => {
  const parts = durationParts(ms)
  return (['d', 'h', 'min', 's'] as const)
    .flatMap((unit) => {
      const count = parts[unit]
      return count === undefined ? [] : [interpolate(strings[unit], { count })]
    })
    .join(' ')
}
