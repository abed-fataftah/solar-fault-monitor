import type { FaultDto } from '@solar/shared'
import { Dialog } from 'radix-ui'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './button'
import { cn } from './cn'
import { useFaultText } from './fault-text'
import { icons } from './icons'

export type CauseSheetProps = {
  readonly fault: FaultDto | null
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly onShow?: () => void
}

// shadcn sheet (Radix Dialog), side bottom. Radix traps focus, closes on Esc
// and returns focus to the opener; the handle is a labelled close button.
export function CauseSheet({ fault, open, onOpenChange, onShow }: CauseSheetProps) {
  return (
    <Dialog.Root open={open && fault !== null} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className={cn(
            'fixed inset-0 z-40 bg-overlay',
            'data-[state=open]:animate-overlay-in data-[state=closed]:animate-overlay-out',
          )}
        />
        {fault !== null && <SheetContent fault={fault} onShow={onShow} />}
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function SheetContent({
  fault,
  onShow,
}: {
  readonly fault: FaultDto
  readonly onShow?: () => void
}) {
  const { t } = useTranslation()
  const { title, detail } = useFaultText(fault)
  // The sheet opens from a card's own button, not a Dialog.Trigger, so Radix has
  // nothing to return focus to. Remember the opener while rendering, before
  // focus moves into the sheet, and focus it again on close.
  const opener = useRef(document.activeElement)
  return (
    <Dialog.Content
      onCloseAutoFocus={(event) => {
        if (opener.current instanceof HTMLElement && opener.current.isConnected) {
          event.preventDefault()
          opener.current.focus()
        }
      }}
      data-slot="sheet"
      className={cn(
        'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-(--layout-max-phone) flex-col gap-3',
        'rounded-t-sheet bg-surface-raised px-5 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]',
        'data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out',
      )}
    >
      <Dialog.Close
        aria-label={t('common.close')}
        className="mx-auto flex h-11 w-16 items-center justify-center rounded-full"
      >
        <span aria-hidden="true" className="h-1 w-9 rounded-full bg-subtle" />
      </Dialog.Close>
      <Dialog.Title className="text-card-title font-semibold">{title}</Dialog.Title>
      <Dialog.Description className="text-body text-cause">{detail}</Dialog.Description>
      {onShow !== undefined && (
        <Button size="block" onClick={onShow} className="mt-1">
          {t('actions.showOn3d')}
          <icons.showArrow aria-hidden="true" className="rtl:rotate-180" />
        </Button>
      )}
    </Dialog.Content>
  )
}
