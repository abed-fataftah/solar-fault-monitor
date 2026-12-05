import { faultUrl, formatDuration, type FaultDto } from '@solar/shared'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { historyMeta } from '@/history/history-model'
import { currentLocale } from '@/i18n'
import { resources } from '@/i18n/resources'
import { cn } from './cn'
import { faultTone, type FaultTone } from './fault-text'
import { icons } from './icons'
import { bidiComponents } from './trans-components'

// The card's colours (spec 0004) on a slim row; a demo fault keeps its dashed
// border open or cleared (spec 0010, AC-3).
const TONE: Readonly<Record<FaultTone, string>> = {
  critical: 'border-border-critical bg-critical',
  warning: 'border-border-warning bg-warning',
  cleared: 'border-border-ok bg-ok',
  demo: 'border-demo-dashed bg-demo',
}

const META_TEXT: Readonly<Record<FaultTone, string>> = {
  critical: 'text-critical-foreground',
  warning: 'text-warning-foreground',
  cleared: 'text-ok-foreground',
  demo: 'text-demo-foreground',
}

const SEP = ' · '

export type HistoryRowProps = {
  readonly fault: FaultDto
  readonly className?: string
}

/** One past or open fault in History: a single link to its fault page. */
export function HistoryRow({ fault, className }: HistoryRowProps) {
  const { t } = useTranslation()
  const locale = currentLocale()
  const tone = faultTone(fault)
  const cleared = fault.clearedAt !== null
  const Icon = cleared ? icons.backToNormal : icons[fault.severity]
  const meta = historyMeta(fault, locale)

  return (
    <Link
      to={faultUrl(fault.id)}
      state={{ from: 'history' }}
      data-slot="history-row"
      data-tone={tone}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-card border px-3.5 py-2.5',
        'transition-colors duration-(--motion-clear)',
        TONE[tone],
        fault.demo && 'border-dashed',
        className,
      )}
    >
      <Icon aria-hidden="true" className={cn('size-5 shrink-0', META_TEXT[tone])} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-body font-semibold">{t(`faults.${fault.type}.title`)}</span>
        <span className={cn('text-small', META_TEXT[tone])}>
          {fault.demo && `${t('fault.demoPrefix')}${SEP}`}
          <Trans
            i18nKey="history.started"
            values={{ time: meta.started }}
            components={bidiComponents}
          />
          {SEP}
          {meta.end.kind === 'ongoing' ? (
            t('history.ongoing')
          ) : (
            <>
              <Trans
                i18nKey="history.cleared"
                values={{ time: meta.end.time }}
                components={bidiComponents}
              />
              {SEP}
              <Trans
                i18nKey="history.lasted"
                values={{
                  // The same helper as the card and the push (AC-11).
                  duration: formatDuration(meta.end.lastedMs, resources[locale].translation.time),
                }}
                components={bidiComponents}
              />
            </>
          )}
        </span>
      </span>
    </Link>
  )
}
