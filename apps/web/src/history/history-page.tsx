import type { FaultDto } from '@solar/shared'
import { useTranslation } from 'react-i18next'
import { liveView } from '@/live/live-model'
import { LiveHeader } from '@/live/live-header'
import { useLiveData } from '@/live/live-context'
import { currentLocale } from '@/i18n'
import { AppShell } from '@/ui/app-shell'
import { Button } from '@/ui/button'
import { cn } from '@/ui/cn'
import { HistoryRow } from '@/ui/history-row'
import { icons } from '@/ui/icons'
import { Switch } from '@/ui/switch'
import { dayLabel, groupByDay, type DayLabel } from './history-model'
import { useHistory } from './use-history'

const SKELETON_ROWS = 4

/**
 * `/history` (spec 0010): every fault, newest first, grouped by the phone's
 * local day, with a remembered demo switch and "Load more". A child of the
 * live layout, so the stream stays open and its fault events refresh this list.
 */
export function HistoryPage() {
  const { t } = useTranslation()
  const live = useLiveData()
  const view = liveView(live.query.data, live.link)
  const { query, faults, showDemo, setShowDemo } = useHistory()

  return (
    <AppShell header={<LiveHeader view={view} />}>
      <div className="flex flex-col gap-4 pt-2">
        <h1 className="sr-only">{t('tabs.history')}</h1>
        <Switch
          checked={showDemo}
          onCheckedChange={setShowDemo}
          label="history.showDemo"
          className="self-start px-1"
        />
        {faults === null ? (
          query.isError ? (
            <HistoryError onRetry={() => void query.refetch()} />
          ) : (
            <HistoryLoading />
          )
        ) : faults.length === 0 ? (
          <HistoryEmpty showDemo={showDemo} />
        ) : (
          <>
            {/* "Today" is judged at the last fetch, so each refetch redraws it. */}
            <HistoryList faults={faults} now={new Date(query.dataUpdatedAt)} />
            {query.hasNextPage && (
              <Button
                variant="secondary"
                className="self-center"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage
                  ? t('history.loading')
                  : query.isFetchNextPageError
                    ? t('history.tryAgain')
                    : t('history.loadMore')}
              </Button>
            )}
          </>
        )}
      </div>
    </AppShell>
  )
}

export function HistoryList({
  faults,
  now,
}: {
  readonly faults: readonly FaultDto[]
  readonly now: Date
}) {
  const locale = currentLocale()
  return (
    <div className="flex flex-col gap-2">
      {groupByDay(faults).map((group) => (
        <section key={group.faults[0]?.id ?? group.day} className="flex flex-col gap-2">
          <DayHeader label={dayLabel(group.day, now, locale)} />
          <ul className="flex flex-col gap-2">
            {group.faults.map((fault) => (
              <li key={fault.id}>
                <HistoryRow fault={fault} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function DayHeader({ label }: { readonly label: DayLabel }) {
  const { t } = useTranslation()
  return (
    // The document scrolls, so the header sticks to the top of the page (AC-4).
    <h2 className="sticky top-0 z-10 bg-background px-1 pt-2 pb-1 text-label font-medium text-muted-foreground">
      {label.kind === 'date' ? <bdi>{label.text}</bdi> : t(`history.${label.kind}`)}
    </h2>
  )
}

export function HistoryLoading() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="px-1 text-body text-muted-foreground">
        {t('history.loading')}
      </p>
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div
          key={index}
          data-slot="skeleton"
          aria-hidden="true"
          className="h-[62px] rounded-card bg-surface-raised"
        />
      ))}
    </div>
  )
}

export function HistoryEmpty({ showDemo }: { readonly showDemo: boolean }) {
  const { t } = useTranslation()
  const strings = showDemo ? 'empty' : 'emptyReal'
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <icons.backToNormal aria-hidden="true" className="size-8 text-ok-foreground" />
      <p className="text-title font-medium">{t(`history.${strings}.title`)}</p>
      <p className="text-body text-muted-foreground">{t(`history.${strings}.body`)}</p>
    </div>
  )
}

export function HistoryError({
  onRetry,
  className,
}: {
  readonly onRetry: () => void
  readonly className?: string
}) {
  const { t } = useTranslation()
  return (
    <div className={cn('flex flex-col items-center gap-3 px-4 py-10 text-center', className)}>
      <p role="alert" className="text-title font-medium">
        {t('history.error')}
      </p>
      <Button variant="secondary" onClick={onRetry}>
        {t('history.retry')}
      </Button>
    </div>
  )
}
