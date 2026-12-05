import { LOCALES, type Locale } from '@solar/shared'
import { createInstance } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { resources } from './resources'
import { isLocale, readStoredLocale, saveLocale } from './stored-locale'

export { isLocale }

/** The app's one i18next instance; react-i18next binds to it on init. */
export const i18n = createInstance()

const DIRECTION: Readonly<Record<Locale, 'rtl' | 'ltr'>> = { ar: 'rtl', en: 'ltr' }

/**
 * The language to open in: the one you last picked, else Arabic when the
 * device language is Arabic, else English (spec 0011, AC-1 and AC-2).
 */
export const startLocale = (stored: Locale | null, deviceLanguage: string): Locale =>
  stored ?? (deviceLanguage.toLowerCase().startsWith('ar') ? 'ar' : 'en')

/** The other language, for the language button. */
export const otherLocale = (locale: Locale): Locale => (locale === 'ar' ? 'en' : 'ar')

/** The active language, narrowed to a `Locale`. */
export const currentLocale = (): Locale => {
  const language = i18n.resolvedLanguage ?? i18n.language
  return isLocale(language) ? language : 'en'
}

const applyToDocument = (locale: Locale): void => {
  document.documentElement.lang = locale
  document.documentElement.dir = DIRECTION[locale]
  document.title = i18n.t('app.title')
}

/** Switches the language and sets `<html lang dir>` and the tab title. Never saves. */
export const setLanguage = (locale: Locale): void => {
  void i18n.changeLanguage(locale)
  applyToDocument(locale)
}

/** The language button's tap: switch, then remember it for every later open. */
export const chooseLanguage = (locale: Locale): void => {
  setLanguage(locale)
  saveLocale(locale)
}

/**
 * Starts i18next synchronously with both bundled languages and sets
 * `<html lang dir>` and the tab title. Call once, before the first render.
 */
export const initI18n = (
  locale: Locale = startLocale(readStoredLocale(), navigator.language),
): void => {
  void i18n.use(initReactI18next).init({
    resources,
    lng: locale,
    fallbackLng: 'en',
    supportedLngs: [...LOCALES],
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  })
  applyToDocument(locale)
}
