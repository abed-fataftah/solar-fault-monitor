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

/**
 * `2 Dec 2026`, or `2 Dec` without the year (spec 0010): device local day,
 * short month in the app's language, Western digits in both.
 */
export const formatShortDate = (iso: string, language: string, withYear: boolean): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    numberingSystem: 'latn',
  }).format(new Date(iso))
