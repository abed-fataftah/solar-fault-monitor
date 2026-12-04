import type { Severity } from '@solar/shared'
import { useTranslation } from 'react-i18next'
import { Button } from '@/ui/button'
import { cn } from '@/ui/cn'
import type { PanelPart } from '@/ui/fault-part'
import { PanelThumb } from '@/ui/panel-thumb'

export type PanelFallbackProps = {
  /** `unavailable`: no WebGL, or the 3D chunk failed. `lost`: the WebGL context was lost. */
  readonly reason: 'unavailable' | 'lost'
  /** The focused fault's part and severity; `null` draws a calm panel. */
  readonly part: PanelPart | null
  readonly severity?: Severity
  /** For `lost`: the "Reload 3D" button. */
  readonly onReload?: () => void
  readonly className?: string
}

/** The 2D stand in for the scene (spec 0007, AC-10): the large thumbnail, lit, and why. */
export function PanelFallback({ reason, part, severity, onReload, className }: PanelFallbackProps) {
  const { t } = useTranslation()
  return (
    <div
      data-slot="panel-fallback"
      className={cn(
        'flex flex-col items-center justify-center gap-3 bg-card p-4 text-center',
        className,
      )}
    >
      <PanelThumb part={part} severity={severity} large />
      <p role="status" className="text-body text-muted-foreground">
        {t(reason === 'lost' ? 'panel.lost' : 'panel.unavailable')}
      </p>
      {reason === 'lost' && onReload !== undefined && (
        <Button variant="secondary" onClick={onReload}>
          {t('panel.reload')}
        </Button>
      )}
    </div>
  )
}
