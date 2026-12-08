import type { Locale } from '@solar/shared'
import ar from '@solar/shared/locales/ar.json'
import en from '@solar/shared/locales/en.json'

/** Both languages, bundled, so i18next starts synchronously (spec 0004, AC-8). */
export const resources = {
  en: { translation: en },
  ar: { translation: ar },
} as const satisfies Record<Locale, { translation: typeof en }>
