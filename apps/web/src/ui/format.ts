// Time helpers for cards and tiles (spec 0004, API surface). Device local time,
// 24 hour, Western digits in both languages.

const pad = (n: number): string => String(n).padStart(2, '0')

/** `14:32`, or `14:33:05` with seconds. */
export const formatClock = (iso: string, withSeconds = false): string => {
  const date = new Date(iso)
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return withSeconds ? `${clock}:${pad(date.getSeconds())}` : clock
}

// The "Lasted" duration moved to the shared `formatDuration` (spec 0005), so
// the card and the push read the same.
