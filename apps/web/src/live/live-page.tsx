import type { FaultDto } from '@solar/shared'
import { useTranslation } from 'react-i18next'
import { AlertsControl } from '@/alerts/alerts-control'
import { AppShell } from '@/ui/app-shell'
import { FaultCard } from '@/ui/fault-card'
import { LanguageButton } from '@/ui/language-button'
import { announce } from '@/ui/live-region'
import { StatusBadge } from '@/ui/status-badge'
import { ValueTile } from '@/ui/value-tile'
import { liveView, secondsSince, type LiveView, type MainBadge } from './live-model'
import { useLive, useNow } from './use-live'

/**
 * `/`, the Live screen (design.md, direction B; spec 0006): status line, the
 * open fault cards, then the tile grid with power as the two column hero.
 * "Show on 3D panel" joins the cards when feature 8 builds that screen.
 */
export function LivePage() {
  const { t } = useTranslation()
  const query = useLive((fault: FaultDto) => announce(t(`faults.${fault.type}.title`)))
  const view = liveView(query.data)

  return (
    <AppShell
      header={
        <>
          {view.extra !== null && <StatusBadge kind={view.extra} className="max-sm:hidden" />}
          <MainStatusBadge main={view.main} />
          <LanguageButton />
        </>
      }
    >
      <h1 className="sr-only">{t('app.name')}</h1>
      <AlertsControl />
      <div className="flex flex-col gap-4 pt-2">
        <StatusText status={view.status} />
        {view.faults.map((fault) => (
          <FaultCard key={fault.id} fault={fault} large />
        ))}
        <section aria-label={t('tabs.live')} className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {view.tiles.map(({ metric, ...tile }) => (
            <ValueTile key={metric} metric={metric} {...tile} />
          ))}
        </section>
      </div>
    </AppShell>
  )
}

function MainStatusBadge({ main }: { readonly main: MainBadge }) {
  const offlineSince = main.kind === 'offline' ? main.since : null
  const now = useNow(offlineSince !== null)
  return offlineSince === null ? (
    <StatusBadge kind={main.kind === 'online' ? 'online' : 'connecting'} />
  ) : (
    <StatusBadge kind="offline" offlineSeconds={secondsSince(offlineSince, now)} />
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
