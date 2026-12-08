import type en from '@solar/shared/locales/en.json'

// Typed keys: `t('metrics.voltage')` typechecks, a misspelt key does not.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof en }
  }
}
