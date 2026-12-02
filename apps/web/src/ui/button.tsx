import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from './cn'

// shadcn button, retuned to the tokens: pill, 44 px minimum, colour only
// transitions on dur-fast-2, no opacity for disabled (spec 0004, AC-5).
const buttonVariants = cva(
  [
    'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5',
    'text-body font-medium whitespace-nowrap select-none',
    'transition-colors',
    'disabled:pointer-events-none disabled:bg-surface-raised disabled:text-subtle',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary-hover active:bg-secondary-hover',
      },
      size: {
        default: '',
        // Direction B: the full width primary on a phone screen.
        block: 'min-h-12 w-full font-semibold',
      },
    },
    defaultVariants: { variant: 'primary', size: 'default' },
  },
)

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Render the child element (an `<a href>`) with the button's look. */
    readonly asChild?: boolean
  }

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button'
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...(asChild ? {} : { type: 'button' as const })}
      {...props}
    />
  )
}
