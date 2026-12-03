// Push notification text (spec 0005, "Push"). Pure: reads the same locale
// files as the app and fills them with the shared `interpolate`, because the
// server does not run i18next.
import {
  LOCALE_DIR,
  faultUrl,
  formatDuration,
  formatValue,
  interpolate,
  type FaultDto,
  type Locale,
  type PushPayload,
} from '@solar/shared'
import arFile from '@solar/shared/locales/ar.json'
import en from '@solar/shared/locales/en.json'
import type { PushEvent } from './types.ts'

// `_draft` marks the Arabic file as unreviewed (feature 14); it is not a string.
const { _draft: _arDraft, ...ar } = arFile

const STRINGS: Readonly<Record<Locale, typeof en>> = { en, ar }

export type PushText = { readonly title: string; readonly body: string }

export const pushText = (fault: FaultDto, kind: PushEvent['kind'], locale: Locale): PushText => {
  const strings = STRINGS[locale]
  const forType = strings.faults[fault.type]

  if (kind === 'cleared') {
    const lastedMs =
      fault.clearedAt === null ? 0 : Date.parse(fault.clearedAt) - Date.parse(fault.openedAt)
    return {
      title: forType.cleared,
      body: interpolate(strings.fault.lasted, {
        duration: formatDuration(lastedMs, strings.time),
      }),
    }
  }

  const trigger = formatValue(fault.triggerValue, fault.metricUnit, locale)
  const body = fault.demo
    ? interpolate(forType.causeDemo, {})
    : fault.limitValue === null
      ? interpolate(forType.causeNoLimit, { trigger })
      : interpolate(forType.cause, {
          trigger,
          limit: formatValue(fault.limitValue, fault.metricUnit, locale),
        })
  return { title: forType.title, body }
}

/** The JSON one subscription receives for one event. */
export const pushPayload = (event: PushEvent, locale: Locale): PushPayload => ({
  ...pushText(event.fault, event.kind, locale),
  tag: event.fault.type,
  url: faultUrl(event.fault.id),
  lang: locale,
  dir: LOCALE_DIR[locale],
})
