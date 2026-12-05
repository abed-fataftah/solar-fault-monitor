import { API_ROUTES, FaultDetailSchema, FaultIdParamSchema } from '@solar/shared'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { getJson, isNotFound } from '@/api'
import { AppShell } from '@/ui/app-shell'
import { Button } from '@/ui/button'
import { FaultCard } from '@/ui/fault-card'
import { LanguageButton } from '@/ui/language-button'
import { StatusBadge } from '@/ui/status-badge'
import { FaultDetails } from './fault-details'
import { pollInterval, WAKE_TIMEOUT_MS } from './fault-poll'

/** Which screen opened this page: a History row (spec 0010, AC-10) or a chart band (spec 0013, AC-6). */
const cameFrom = (state: unknown): 'history' | 'charts' | null =>
  typeof state === 'object' && state !== null && 'from' in state
    ? state.from === 'history'
      ? 'history'
      : state.from === 'charts'
        ? 'charts'
        : null
    : null

/**
 * `/faults/:id`, the alert card a push opens (spec 0005, AC-13), with its
 * details list (spec 0010, AC-10).
 */
export function FaultPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const from = cameFrom(useLocation().state)
  const params = FaultIdParamSchema.safeParse(useParams())
  const id = params.success ? params.data.id : null

  const query = useQuery({
    queryKey: ['fault', id],
    enabled: id !== null,
    queryFn: ({ signal }) =>
      getJson(
        API_ROUTES.fault(id ?? 0),
        FaultDetailSchema,
        AbortSignal.any([signal, AbortSignal.timeout(WAKE_TIMEOUT_MS)]),
      ),
    retry: (count, error) => !isNotFound(error) && count < 3,
    refetchInterval: (q) => pollInterval(q.state.data, q.state.error),
  })

  const notFound = id === null || isNotFound(query.error)
  const detail = query.data

  return (
    <AppShell
      activeTab={null}
      header={
        <>
          {!notFound && detail === undefined && <StatusBadge kind="connecting" />}
          <LanguageButton />
        </>
      }
    >
      <div className="flex flex-col gap-4 pt-2">
        {notFound ? (
          <p role="status" className="px-1 text-title font-medium">
            {t('fault.notFound')}
          </p>
        ) : detail === undefined ? (
          <>
            <p role="status" className="px-1 text-title font-medium">
              {t('common.loading')}
            </p>
            <div aria-hidden="true" className="h-28 rounded-card bg-surface-raised" />
          </>
        ) : (
          <>
            <FaultCard
              fault={detail.fault}
              large
              // Only an open fault can be shown on the 3D panel (spec 0007, AC-7).
              onShow={
                detail.fault.clearedAt === null
                  ? () => void navigate(`/panel?fault=${detail.fault.id}`)
                  : undefined
              }
            />
            <FaultDetails fault={detail.fault} />
          </>
        )}
        {from !== null ? (
          // Going back keeps History's loaded pages and the charts' range and scroll.
          <Button variant="secondary" className="self-start" onClick={() => void navigate(-1)}>
            {from === 'history' ? t('actions.backToHistory') : t('actions.backToCharts')}
          </Button>
        ) : (
          <Button asChild variant="secondary" className="self-start">
            <Link to="/">{t('actions.backToLive')}</Link>
          </Button>
        )}
      </div>
    </AppShell>
  )
}
