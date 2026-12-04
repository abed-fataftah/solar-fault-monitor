import type { FaultDto } from '@solar/shared'
import { RadioGroup } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import { cn } from './cn'
import { icons } from './icons'

export type FaultChipsProps = {
  /** Open faults, in `sortFaults` order. */
  readonly faults: readonly FaultDto[]
  /** The checked chip: the focused fault. */
  readonly value: number | null
  readonly onValueChange: (id: number) => void
  /** Already translated group label. */
  readonly label: string
  readonly className?: string
}

/**
 * One chip per open fault (severity icon plus title) as a radio group: arrow
 * keys move between chips (and follow the layout direction), only the checked
 * chip is in the tab order. Its accessible name is the fault title.
 */
export function FaultChips({ faults, value, onValueChange, label, className }: FaultChipsProps) {
  const { t, i18n } = useTranslation()
  return (
    <RadioGroup.Root
      aria-label={label}
      dir={i18n.dir()}
      value={value === null ? '' : String(value)}
      onValueChange={(id) => onValueChange(Number(id))}
      className={cn('flex flex-wrap gap-2', className)}
    >
      {faults.map((fault) => {
        const SeverityIcon = icons[fault.severity]
        return (
          <RadioGroup.Item
            key={fault.id}
            value={String(fault.id)}
            data-slot="fault-chip"
            data-severity={fault.severity}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4',
              'text-small font-medium text-muted-foreground transition-colors hover:text-foreground',
              fault.demo && 'border-dashed border-demo-dashed',
              'data-[state=checked]:bg-surface-raised data-[state=checked]:text-foreground',
              fault.severity === 'critical' && 'data-[state=checked]:border-border-critical',
              fault.severity === 'warning' && 'data-[state=checked]:border-border-warning',
            )}
          >
            <SeverityIcon
              aria-hidden="true"
              className={cn(
                'size-4 shrink-0',
                fault.severity === 'critical'
                  ? 'text-critical-foreground'
                  : 'text-warning-foreground',
              )}
            />
            {fault.demo && `${t('fault.demoPrefix')} · `}
            {t(`faults.${fault.type}.title`)}
          </RadioGroup.Item>
        )
      })}
    </RadioGroup.Root>
  )
}
