import { formatDuration, formatValue, type FaultDto } from '@solar/shared'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { currentLocale } from '@/i18n'
import { resources } from '@/i18n/resources'
import { Isolate } from '@/ui/bidi'
import { formatClock, formatShortDate } from '@/ui/format'
import { bidiComponents } from '@/ui/trans-components'

/**
 * `2 Dec 2026 · 14:02:07`, in the phone's local time. Two runs, so a narrow
 * column breaks the line at the `·`, never inside the date or the time.
 */
const stamp = (iso: string, language: string): ReactNode => (
  <>
    <Isolate>{formatShortDate(iso, language, true)}</Isolate>
    {' · '}
    <Isolate>{formatClock(iso, true)}</Isolate>
  </>
)

/**
 * The details under the card on the fault page (spec 0010, AC-10): times,
 * worst value and whether the alert was delivered, for the results chapter.
 */
export function FaultDetails({ fault }: { readonly fault: FaultDto }) {
  const { t } = useTranslation()
  const locale = currentLocale()
  const offline = fault.type === 'offline'

  const rows: readonly (readonly [string, ReactNode])[] = [
    [t('fault.details.started'), stamp(fault.openedAt, locale)],
    [
      // `offline` is stamped by the server's timer, not the board (spec 0002).
      t(offline ? 'fault.details.detectedServer' : 'fault.details.detectedBoard'),
      stamp(fault.detectedAt, locale),
    ],
    fault.clearedAt === null
      ? [t('fault.details.cleared'), t('fault.details.ongoing')]
      : [t('fault.details.cleared'), stamp(fault.clearedAt, locale)],
    ...(fault.clearedAt === null
      ? []
      : ([
          [
            t('fault.details.lasted'),
            <Isolate key="v">
              {formatDuration(
                Date.parse(fault.clearedAt) - Date.parse(fault.openedAt),
                resources[locale].translation.time,
              )}
            </Isolate>,
          ],
        ] as const)),
    // A demo or offline fault has no measured worst value worth showing.
    ...(fault.demo || offline
      ? []
      : ([
          [
            t('fault.details.worst'),
            fault.limitValue === null ? (
              <Trans
                key="v"
                i18nKey="fault.details.worstNoLimit"
                values={{ worst: formatValue(fault.worstValue, fault.metricUnit, locale) }}
                components={bidiComponents}
              />
            ) : (
              <Trans
                key="v"
                i18nKey="fault.details.worstValue"
                values={{
                  worst: formatValue(fault.worstValue, fault.metricUnit, locale),
                  limit: formatValue(fault.limitValue, fault.metricUnit, locale),
                }}
                components={bidiComponents}
              />
            ),
          ],
        ] as const)),
    [
      t('fault.details.alert'),
      fault.pushSentAt === null ? (
        t('fault.details.alertNone')
      ) : (
        <Trans
          key="v"
          i18nKey="fault.details.alertSent"
          values={{ time: formatClock(fault.pushSentAt, true) }}
          components={bidiComponents}
        />
      ),
    ],
  ]

  return (
    <dl
      data-slot="fault-details"
      className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-card border border-border bg-card p-4 text-body"
    >
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
