import { cva } from 'class-variance-authority'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { LimitStatus } from '@solar/shared'
import { Button } from './button'
import { cn } from './cn'
import { icons } from './icons'

// The badge beside a board limit (spec 0014, AC-11): an icon and a word for
// each state, never colour alone. The waiting icon is static, like Connecting.
const limitBadgeVariants = cva(
  [
    'inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-small whitespace-nowrap',
    'transition-colors duration-(--dur-mod-1)',
    '[&_svg]:size-3.5 [&_svg]:shrink-0',
  ],
  {
    variants: {
      status: {
        applied: 'bg-ok text-ok-foreground',
        waiting: 'bg-surface-raised text-muted-foreground',
        offline: 'bg-surface-raised text-muted-foreground',
        not_taken: 'bg-warning text-warning-foreground',
      },
    },
  },
)

export function LimitBadge({ status }: { readonly status: LimitStatus }) {
  const { t } = useTranslation()
  return (
    <span data-slot="badge" className={limitBadgeVariants({ status })}>
      <LimitBadgeIcon status={status} />
      <span className="whitespace-normal">{t(`limits.status.${status}`)}</span>
    </span>
  )
}

function LimitBadgeIcon({ status }: { readonly status: LimitStatus }) {
  switch (status) {
    case 'applied':
      return <icons.limitApplied aria-hidden="true" />
    case 'waiting':
      return <icons.limitWaiting aria-hidden="true" />
    case 'offline':
      return <icons.limitOffline aria-hidden="true" />
    case 'not_taken':
      return <icons.limitNotTaken aria-hidden="true" />
    default:
      return status satisfies never
  }
}

export type LimitFieldProps = {
  readonly id: string
  /** Already translated: "Overheat". */
  readonly label: string
  /** "°C", "W", "%", "s": sits with the number, left to right in both languages. */
  readonly unit: string
  readonly value: string
  readonly inputMode: 'decimal' | 'numeric'
  readonly onChange: (text: string) => void
  readonly onStep: (direction: -1 | 1) => void
  readonly canDecrease: boolean
  readonly canIncrease: boolean
  /** "30 to 80 °C". */
  readonly range: ReactNode
  /** "Clears below 46.0 °C"; board limits only. */
  readonly clears?: ReactNode
  /** The badge; board limits only (the server applies the offline time). */
  readonly status?: LimitStatus
  /** Already translated; shown under the field and tied to the input. */
  readonly error?: string | null
  readonly disabled?: boolean
}

/**
 * One limit (spec 0014, AC-10): label and badge, then − , the number with
 * its unit, and +. Under it the range, the clear point, and any error. The −
 * and + keep their meaning in Arabic; only their places swap with the row.
 */
export function LimitField({
  id,
  label,
  unit,
  value,
  inputMode,
  onChange,
  onStep,
  canDecrease,
  canIncrease,
  range,
  clears,
  status,
  error,
  disabled = false,
}: LimitFieldProps) {
  const { t } = useTranslation()
  const metaId = `${id}-meta`
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const invalid = error !== undefined && error !== null
  const notTaken = status === 'not_taken'
  const describedBy = [metaId, invalid ? errorId : null, notTaken ? hintId : null]
    .filter((part) => part !== null)
    .join(' ')

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <label htmlFor={id} className="text-body font-medium">
          {label}
        </label>
        {status !== undefined && <LimitBadge status={status} />}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          className="size-11 px-0"
          aria-label={t('limits.decrease', { field: label })}
          aria-controls={id}
          disabled={disabled || !canDecrease}
          onClick={() => onStep(-1)}
        >
          <icons.decrease aria-hidden="true" />
        </Button>
        {/* The number and its unit read left to right in both languages (design.md). */}
        <div
          dir="ltr"
          className={cn(
            'flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full border bg-background px-4',
            'transition-colors focus-within:border-ring',
            invalid ? 'border-border-critical' : 'border-input',
          )}
        >
          <input
            id={id}
            type="text"
            inputMode={inputMode}
            autoComplete="off"
            spellCheck={false}
            value={value}
            disabled={disabled}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onChange={(event) => onChange(event.target.value)}
            className="w-full min-w-0 bg-transparent text-center text-value font-medium tabular-nums outline-none focus-visible:outline-none disabled:text-subtle"
          />
          <span aria-hidden="true" className="shrink-0 text-label text-muted-foreground">
            {unit}
          </span>
        </div>
        <Button
          variant="secondary"
          className="size-11 px-0"
          aria-label={t('limits.increase', { field: label })}
          aria-controls={id}
          disabled={disabled || !canIncrease}
          onClick={() => onStep(1)}
        >
          <icons.increase aria-hidden="true" />
        </Button>
      </div>

      <p id={metaId} className="flex flex-wrap gap-x-3 gap-y-0.5 text-small text-muted-foreground">
        <span>{range}</span>
        {clears !== undefined && <span>{clears}</span>}
      </p>
      {invalid && (
        <p id={errorId} className="text-small text-critical-foreground">
          {error}
        </p>
      )}
      {notTaken && (
        <p id={hintId} className="text-small text-warning-foreground">
          {t('limits.notTakenHint')}
        </p>
      )}
    </div>
  )
}
