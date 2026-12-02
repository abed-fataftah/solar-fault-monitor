import { formatValue, type FaultDto } from '@solar/shared'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { currentLocale } from '@/i18n'
import { bidiComponents } from './trans-components'
import { durationParts } from './format'

export type FaultTone = 'critical' | 'warning' | 'cleared' | 'demo'

/** Which look a fault card takes: cleared wins, then demo, then its severity. */
export const faultTone = (fault: FaultDto): FaultTone =>
  fault.clearedAt !== null ? 'cleared' : fault.demo ? 'demo' : fault.severity

export type FaultText = {
  readonly title: string
  /** The cause line of an open fault, or "Lasted 3 min" for a cleared one. */
  readonly detail: ReactNode
}

/**
 * Title and detail line of a fault (spec 0004, FaultCard content rules), shared
 * by `FaultCard` and `CauseSheet`.
 */
export const useFaultText = (fault: FaultDto): FaultText => {
  const { t } = useTranslation()
  const locale = currentLocale()

  if (fault.clearedAt !== null) {
    const parts = durationParts(Date.parse(fault.clearedAt) - Date.parse(fault.openedAt))
    const duration = [
      parts.h !== undefined && t('time.h', { count: parts.h }),
      parts.min !== undefined && t('time.min', { count: parts.min }),
      parts.s !== undefined && t('time.s', { count: parts.s }),
    ]
      .filter((part): part is string => typeof part === 'string')
      .join(' ')
    return {
      title: t(`faults.${fault.type}.cleared`),
      detail: <Trans i18nKey="fault.lasted" values={{ duration }} components={bidiComponents} />,
    }
  }

  const trigger = formatValue(fault.triggerValue, fault.metricUnit, locale)
  const detail = fault.demo ? (
    t(`faults.${fault.type}.causeDemo`)
  ) : fault.limitValue === null ? (
    <Trans
      i18nKey={`faults.${fault.type}.causeNoLimit`}
      values={{ trigger }}
      components={bidiComponents}
    />
  ) : (
    <Trans
      i18nKey={`faults.${fault.type}.cause`}
      values={{ trigger, limit: formatValue(fault.limitValue, fault.metricUnit, locale) }}
      components={bidiComponents}
    />
  )
  return { title: t(`faults.${fault.type}.title`), detail }
}
