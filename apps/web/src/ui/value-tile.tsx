import { formatNumber, type MetricUnit, type Severity } from '@solar/shared'
import { Trans, useTranslation } from 'react-i18next'
import { bidiComponents } from './trans-components'
import { cn } from './cn'
import { formatClock } from './format'
import { Skeleton } from './skeleton'

export type Metric = 'voltage' | 'current' | 'wattage' | 'temperature' | 'light'
export type TileState = 'normal' | 'fault' | 'stale' | 'loading'

export type ValueTileProps = {
  readonly metric: Metric
  readonly value: number | null
  readonly unit: MetricUnit
  readonly state: TileState
  /** For `fault`: which glow. Defaults to critical. */
  readonly severity?: Severity
  /** For `stale`: the last reading's `receivedAt`. */
  readonly staleAt?: string
  /** Power: spans two columns, label at the start and a display size value at the end. */
  readonly hero?: boolean
  readonly className?: string
}

// Live values swap with no animation; tabular digits stop width jumps.
export function ValueTile({
  metric,
  value,
  unit,
  state,
  severity = 'critical',
  staleAt,
  hero = false,
  className,
}: ValueTileProps) {
  const { t } = useTranslation()
  const tone = state === 'fault' ? severity : null
  const stale = state === 'stale'
  const softText = cn(
    'text-muted-foreground',
    tone === 'critical' && 'text-critical-foreground',
    tone === 'warning' && 'text-warning-foreground',
    stale && 'text-subtle',
  )

  return (
    <div
      data-slot="value-tile"
      data-state={state}
      className={cn(
        'flex flex-col gap-1.5 rounded-tile bg-card px-4 py-3.5',
        hero && 'col-span-2 flex-row flex-wrap items-center justify-between gap-x-3',
        tone === 'critical' && 'animate-glow-on bg-critical shadow-glow-critical',
        tone === 'warning' && 'animate-glow-on bg-warning shadow-glow-warning',
        className,
      )}
    >
      {state === 'loading' ? (
        <>
          <span className="sr-only">{t(`metrics.${metric}`)}</span>
          <Skeleton size="label" />
          <Skeleton size="value" />
        </>
      ) : (
        <>
          <span className={cn('text-label', softText)}>{t(`metrics.${metric}`)}</span>
          <bdi
            dir="ltr"
            className={cn(
              'font-medium tabular-nums',
              hero ? 'text-display' : 'text-value',
              tone === 'critical' && 'text-critical-value',
              tone === 'warning' && 'text-warning-foreground',
              stale && 'text-subtle',
            )}
          >
            {value === null ? '-' : formatNumber(value, unit)}
            <span className={cn('ms-1 text-label font-normal', softText)}>{unit}</span>
          </bdi>
          {stale && staleAt !== undefined && (
            <span className="basis-full text-micro text-subtle">
              <Trans
                i18nKey="tile.at"
                values={{ time: formatClock(staleAt, true) }}
                components={bidiComponents}
              />
            </span>
          )}
        </>
      )}
    </div>
  )
}
