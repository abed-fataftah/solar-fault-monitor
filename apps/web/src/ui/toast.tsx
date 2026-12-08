import { Toast as ToastPrimitive } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import { cn } from './cn'
import { icons } from './icons'

/** Fixed by the canvas: 6 s, paused while hovered or focused (Radix does that). */
export const TOAST_DURATION_MS = 6000

export type ToastProps = {
  /** Already translated text. */
  readonly title: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly duration?: number
}

// Radix Toast, styled to the tokens. `type="background"` announces politely.
// Its Provider and Viewport are mounted once in AppShell.
export function Toast({ title, open, onOpenChange, duration = TOAST_DURATION_MS }: ToastProps) {
  const { t } = useTranslation()
  return (
    <ToastPrimitive.Root
      type="background"
      duration={duration}
      open={open}
      onOpenChange={onOpenChange}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-tile bg-surface-raised py-1 ps-4 pe-1 text-body',
        'data-[state=open]:animate-toast-in data-[state=closed]:animate-toast-out',
        'data-[swipe=move]:translate-y-(--radix-toast-swipe-move-y)',
        'data-[swipe=end]:animate-toast-out',
      )}
    >
      <ToastPrimitive.Title className="flex-1">{title}</ToastPrimitive.Title>
      <ToastPrimitive.Close
        aria-label={t('common.close')}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
      >
        <icons.close aria-hidden="true" className="size-5" />
      </ToastPrimitive.Close>
    </ToastPrimitive.Root>
  )
}

export function ToastViewport() {
  return (
    <ToastPrimitive.Viewport
      className={cn(
        'fixed inset-x-4 bottom-28 z-50 mx-auto flex max-w-[calc(var(--layout-max-phone)-2rem)] flex-col gap-2',
        'lg:bottom-6',
      )}
    />
  )
}

export const ToastProvider = ToastPrimitive.Provider
