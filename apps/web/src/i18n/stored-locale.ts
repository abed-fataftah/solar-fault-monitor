import { LOCALES, type Locale } from '@solar/shared'

// The one edge module that touches storage (spec 0011). Only `chooseLanguage`
// saves, and only from a tap; `initI18n` reads once, before the first render.

/** The `localStorage` key holding the language you last picked. */
export const LOCALE_KEY = 'solar.lang'

/** Narrows a string to one of the two languages. */
export const isLocale = (value: string | null): value is Locale =>
  value !== null && (LOCALES as readonly string[]).includes(value)

/** The saved language, or `null` when there is none, it is invalid, or storage throws. */
export const readStoredLocale = (): Locale | null => {
  try {
    const value = localStorage.getItem(LOCALE_KEY)
    return isLocale(value) ? value : null
  } catch {
    return null
  }
}

/** Saves the language; a full or blocked storage is ignored (the switch still happens). */
export const saveLocale = (locale: Locale): void => {
  try {
    localStorage.setItem(LOCALE_KEY, locale)
  } catch {
    // Storage full or blocked: this session still switches, nothing is shown.
  }
}
