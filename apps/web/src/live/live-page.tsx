import type { FaultDto } from '@solar/shared'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { AlertsControl } from '@/alerts/alerts-control'
import { PanelView } from '@/panel3d/panel-view'
import { LAPTOP_QUERY, useMediaQuery } from '@/panel3d/use-media-query'
import { usePanelFocus } from '@/panel3d/use-panel-focus'
import { AppShell } from '@/ui/app-shell'
import { Button } from '@/ui/button'
import { FaultCard } from '@/ui/fault-card'
import { icons } from '@/ui/icons'
import { ValueTile } from '@/ui/value-tile'
import { LiveHeader } from './live-header'
import { liveView, type LiveView } from './live-model'
import { useLiveData } from './live-context'

/**
 * `/`, the Live screen (design.md, direction B; spec 0006): status line, the
 * open fault cards, then the tile grid with power as the two column hero. At
 * 1024 px and up the 3D panel sits first, beside the readings (spec 0007, AC-8);
 * below that its code is never loaded.
 */
export function LivePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { query, link } = useLiveData()
  const view = liveView(query.data, link)
  const laptop = useMediaQuery(LAPTOP_QUERY)
  const focus = usePanelFocus(query.data === undefined ? null : view.faults)

  const showOn3d = (fault: FaultDto) => () => {
    if (laptop) focus.select(fault.id)
    else void navigate(`/panel?fault=${fault.id}`)
  }

  return (
    <AppShell
      header={
        <>
          <LiveHeader view={view} />
          <LimitsLink />
        </>
      }
    >
      <h1 className="sr-only">{t('app.name')}</h1>
      <div className="lg:grid lg:grid-cols-(--layout-split) lg:items-start lg:gap-6">
        {laptop && (
          <PanelView
            focusId={focus.focusId}
            focusSeq={focus.focusSeq}
            onTouch={focus.touch}
            className="pt-2 lg:sticky lg:top-4"
          />
        )}
        <div>
          <AlertsControl />
          <div className="flex flex-col gap-4 pt-2">
            <StatusText status={view.status} />
            {view.faults.map((fault) => (
              <FaultCard key={fault.id} fault={fault} large onShow={showOn3d(fault)} />
            ))}
            <section aria-label={t('tabs.live')} className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {view.tiles.map(({ metric, ...tile }) => (
                <ValueTile key={metric} metric={metric} {...tile} />
              ))}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  )
}

function StatusText({ status }: { readonly status: LiveView['status'] }) {
  const { t } = useTranslation()
  const className = 'px-1 text-title font-medium'
  switch (status.kind) {
    case 'loading':
      return (
        <p role="status" className={className}>
          {t('common.loading')}
        </p>
      )
    case 'waiting':
      return <h2 className={className}>{t('live.waiting')}</h2>
    case 'fault':
      return <h2 className={className}>{t(`faults.${status.fault.type}.title`)}</h2>
    case 'faults':
      return <h2 className={className}>{t('live.faults', { number: status.count })}</h2>
    case 'allNormal':
      return <h2 className={className}>{t('live.allNormal')}</h2>
    default:
      return status satisfies never
  }
}

/** The gear that opens the fault limits (spec 0014, AC-10). */
function LimitsLink() {
  const { t } = useTranslation()
  return (
    <Button asChild variant="secondary" className="size-11 px-0">
      <Link to="/limits" aria-label={t('limits.open')}>
        <icons.limits aria-hidden="true" className="size-5" />
      </Link>
    </Button>
  )
}
