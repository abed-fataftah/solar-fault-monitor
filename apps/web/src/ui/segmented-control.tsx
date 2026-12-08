import type { ReactNode } from 'react'
import { cn } from './cn'

export type SegmentedOption<T extends string> = {
  readonly value: T
  readonly label: ReactNode
}

export type SegmentedControlProps<T extends string> = {
  readonly options: readonly SegmentedOption<T>[]
  readonly value: T
  readonly onChange: (value: T) => void
  /** Names the group for screen readers. */
  readonly label: string
  readonly className?: string
}

/**
 * A row of toggle buttons where exactly one is on (spec 0013, AC-3): each is
 * a `<button aria-pressed>`, 44 px tall, in the tab bar's colours.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="segmented-control"
      className={cn('flex gap-1 rounded-tab bg-card p-1', className)}
    >
      {options.map((option) => {
        const pressed = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-11 flex-1 rounded-tab px-3 text-label font-medium whitespace-nowrap transition-colors',
              pressed ? 'bg-brand text-brand-foreground' : 'text-subtle hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
