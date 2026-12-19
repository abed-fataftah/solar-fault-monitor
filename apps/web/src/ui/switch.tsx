import { Switch as SwitchPrimitive } from 'radix-ui'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { ParseKeys } from 'i18next'
import { cn } from './cn'

export type SwitchProps = {
  readonly checked: boolean
  readonly onCheckedChange: (checked: boolean) => void
  /** Locale key of the visible label, e.g. `alerts.label`. */
  readonly label: ParseKeys
  readonly disabled?: boolean
  readonly className?: string
}

// shadcn switch on Radix, retuned: 46 × 28 track, 20 px thumb, inset 4,
// thumb travels 18 px (towards the end, so it flips in RTL).
export function Switch({ checked, onCheckedChange, label, disabled, className }: SwitchProps) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className={cn('inline-flex min-h-11 items-center gap-2.5', className)}>
      <SwitchPrimitive.Root
        id={id}
        data-slot="switch"
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className={cn(
          'peer relative inline-flex h-7 w-[46px] shrink-0 items-center rounded-full border p-[3px]',
          // 44 px tap target around the 28 px track
          "after:absolute after:-inset-y-2.5 after:-inset-x-px after:content-['']",
          'transition-colors',
          'border-input bg-card data-[state=checked]:border-brand data-[state=checked]:bg-brand',
          'disabled:cursor-not-allowed disabled:opacity-50',
        )}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            'pointer-events-none block size-5 rounded-full bg-muted-foreground',
            'transition-transform duration-(--motion-thumb)',
            'data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-brand-foreground',
            'rtl:data-[state=checked]:-translate-x-[18px]',
          )}
        />
      </SwitchPrimitive.Root>
      <label htmlFor={id} className="text-body">
        {t(label)}
      </label>
    </div>
  )
}
