import { LOCALES, type Locale } from '@solar/shared'
import { createInstance } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { resources } from './resources'

/** The app's one i18next instance; react-i18next binds to it on init. */
export const i18n = createInstance()

const DIRECTION: Readonly<Record<Locale, 'rtl' | 'ltr'>> = { ar: 'rtl', en: 'ltr' }

/** Arabic when the device language is Arabic, else English (feature 14 adds the remembered choice). */
export const firstLocale = (deviceLanguage: string): Locale =>
  deviceLanguage.toLowerCase().startsWith('ar') ? 'ar' : 'en'

export const isLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value)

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
}

/** Switches the language and sets `<html lang dir>` in the same step. */
export const setLanguage = (locale: Locale): void => {
  void i18n.changeLanguage(locale)
  applyToDocument(locale)
}

/**
 * Starts i18next synchronously with both bundled languages and sets
 * `<html lang dir>`. Call once, before the first render.
 */
export const initI18n = (locale: Locale = firstLocale(navigator.language)): void => {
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
