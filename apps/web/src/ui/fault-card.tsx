import type { FaultDto } from '@solar/shared'
import { cva } from 'class-variance-authority'
import { useTranslation } from 'react-i18next'
import { Isolate } from './bidi'
import { Button } from './button'
import { cn } from './cn'
import { faultPart } from './fault-part'
import { faultTone, useFaultText, type FaultTone } from './fault-text'
import { formatClock } from './format'
import { icons } from './icons'
import { PanelThumb } from './panel-thumb'

// Arrives with a fade (no movement), its part glows on and then stays still;
// on clear the colours cross fade to calm (spec 0004, motion plan).
const cardVariants = cva(
  [
    'flex animate-fade-in flex-col gap-3 rounded-card border p-3.5',
    'transition-colors duration-(--motion-clear)',
  ],
  {
    variants: {
      tone: {
        critical: 'border-border-critical bg-critical',
        warning: 'border-border-warning bg-warning',
        cleared: 'border-border-ok bg-ok',
        demo: 'border-dashed border-demo-dashed bg-demo',
      },
      large: { true: 'gap-3.5 p-4', false: '' },
    },
  },
)

const META_TEXT: Readonly<Record<FaultTone, string>> = {
  critical: 'text-critical-foreground',
  warning: 'text-warning-foreground',
  cleared: 'text-ok-foreground',
  demo: 'text-demo-foreground',
}

export type FaultCardProps = {
  readonly fault: FaultDto
  /** Shows the primary "Show on 3D panel" button. */
  readonly onShow?: () => void
  /** Shows the secondary "Why?" button. */
  readonly onOpenCause?: () => void
  /** The Live screen size: 92 × 72 thumbnail, 16 px padding. */
  readonly large?: boolean
  readonly className?: string
}

export function FaultCard({
  fault,
  onShow,
  onOpenCause,
  large = false,
  className,
}: FaultCardProps) {
  const { t } = useTranslation()
  const tone = faultTone(fault)
  const cleared = tone === 'cleared'
  const { title, detail } = useFaultText(fault)
  const SeverityIcon = cleared ? icons.backToNormal : icons[fault.severity]
  const word = cleared ? t('fault.backToNormal') : t(`severity.${fault.severity}`)
  const time = formatClock(cleared && fault.clearedAt !== null ? fault.clearedAt : fault.openedAt)

  return (
    <article
      data-slot="fault-card"
      data-tone={tone}
      className={cn(cardVariants({ tone, large }), className)}
    >
      <div className={cn('flex items-center gap-3', large && 'gap-3.5')}>
        <PanelThumb
          part={faultPart(fault.type)}
          severity={cleared ? undefined : fault.severity}
          large={large}
        />
        <div className="flex min-w-0 flex-col gap-[3px]">
          <p className={cn('flex items-center gap-1.5 text-small', META_TEXT[tone])}>
            <SeverityIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <span>
              {fault.demo && `${t('fault.demoPrefix')} · `}
              {word} · <Isolate>{time}</Isolate>
            </span>
          </p>
          <h3 className="text-card-title font-semibold">{title}</h3>
          <p className="text-small text-cause">{detail}</p>
        </div>
      </div>
      {!cleared && (onShow !== undefined || onOpenCause !== undefined) && (
        <div className="flex flex-wrap gap-2">
          {onOpenCause !== undefined && (
            <Button variant="secondary" onClick={onOpenCause}>
              {t('fault.why')}
            </Button>
          )}
          {onShow !== undefined && (
            <Button className="flex-1" onClick={onShow}>
              {t('actions.showOn3d')}
              <icons.showArrow aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          )}
        </div>
      )}
    </article>
  )
}
