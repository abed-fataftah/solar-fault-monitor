// Time helpers for cards and tiles (spec 0004, API surface). Device local time,
// 24 hour, Western digits in both languages.

const pad = (n: number): string => String(n).padStart(2, '0')

/** `14:32`, or `14:33:05` with seconds. */
export const formatClock = (iso: string, withSeconds = false): string => {
  const date = new Date(iso)
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return withSeconds ? `${clock}:${pad(date.getSeconds())}` : clock
}

export type DurationParts = { readonly h?: number; readonly min?: number; readonly s?: number }

/**
 * Splits a duration for the `time.*` keys: under 60 s seconds only, under an
 * hour floored minutes only, else hours and minutes with a zero part dropped.
 */
export const durationParts = (ms: number): DurationParts => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  if (totalSeconds < 60) return { s: totalSeconds }
  const totalMinutes = Math.floor(totalSeconds / 60)
  if (totalMinutes < 60) return { min: totalMinutes }
  const h = Math.floor(totalMinutes / 60)
  const min = totalMinutes % 60
  return min === 0 ? { h } : { h, min }
}
