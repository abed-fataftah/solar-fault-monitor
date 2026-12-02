import type { Locale } from '@solar/shared'
import arFile from '@solar/shared/locales/ar.json'
import en from '@solar/shared/locales/en.json'

// `_draft` marks the Arabic file as unreviewed (feature 14); it is not a string.
const { _draft: _arDraft, ...ar } = arFile

/** Both languages, bundled, so i18next starts synchronously (spec 0004, AC-8). */
export const resources = {
  en: { translation: en },
  ar: { translation: ar },
} as const satisfies Record<Locale, { translation: typeof en }>
