import {
  CHART_RANGES,
  formatValue,
  type ChartMetric,
  type ChartRange,
  type FaultDto,
  type Limits,
  type Locale,
  type ReadingDto,
  type ReadingSeries,
  type SeriesPoint,
} from '@solar/shared'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { currentLocale } from '@/i18n'
import { LiveHeader } from '@/live/live-header'
import { liveView } from '@/live/live-model'
import { useLiveData } from '@/live/live-context'
import { useNow } from '@/live/use-live'
import { AppShell } from '@/ui/app-shell'
import { Button } from '@/ui/button'
import { formatClock, formatShortDate } from '@/ui/format'
import { SegmentedControl } from '@/ui/segmented-control'
import { Skeleton } from '@/ui/skeleton'
import { bidiComponents } from '@/ui/trans-components'
import { METRIC_NAME_KEY, timeScale } from './chart-axis'
import { ChartPanel, PLOT_HEIGHT, type BandLabel } from './chart-panel'
import {
  CHART_ORDER,
  METRIC_UNIT,
  bandsFor,
  chartSummary,
  limitFor,
  nearestPoint,
  nightRuns,
  pickTicks,
  stepIndex,
  xDomain,
} from './series-model'
import { useChartRange, useSeries } from './use-series'

/** Horizontal movement past this is a crosshair drag, not a tap (AC-10). */
const DRAG_PX = 8
const LIVE_TICK_MS = 15_000

/**
 * `/charts` (spec 0013): four stacked charts over one time axis, a remembered
 * range, fault bands that open the fault, limit lines, and a crosshair that
 * reads exact values. A child of the live layout, so the stream keeps 1 h moving.
 */
export function ChartsPage() {
  const { t } = useTranslation()
  const live = useLiveData()
  const view = liveView(live.query.data, live.link)
  const [range, setRange] = useChartRange()
  const query = useSeries(range)

  return (
    <AppShell header={<LiveHeader view={view} />}>
      <div className="flex flex-col gap-4 pt-2">
        <h1 className="sr-only">{t('tabs.charts')}</h1>
        <SegmentedControl
          label={t('charts.range')}
          value={range}
          onChange={setRange}
          options={CHART_RANGES.map((value) => ({ value, label: t(`charts.ranges.${value}`) }))}
        />
        {query.data === undefined ? (
          query.isError ? (
            <ChartsError onRetry={() => void query.refetch()} />
          ) : (
            <ChartsLoading />
          )
        ) : (
          // Keyed by range: a range change hides the crosshair (AC-10).
          <ChartsBody
            key={range}
            series={query.data}
            reading={live.query.data?.reading ?? null}
            limits={live.query.data?.board.limits ?? null}
            online={live.query.data?.board.online ?? true}
          />
        )}
      </div>
    </AppShell>
  )
}

/** The value in a chart's header: the live reading on 1 h, else the last average (AC-3). */
const headerValue = (
  metric: ChartMetric,
  range: ChartRange,
  points: readonly SeriesPoint[],
  reading: ReadingDto | null,
): number | null =>
  range === '1h' ? (reading?.[metric] ?? null) : (points.at(-1)?.[metric].avg ?? null)

/** Readout time: seconds on 1 h, the short date on 7 d (AC-10). */
const readoutTime = (iso: string, range: ChartRange, language: string): string => {
  switch (range) {
    case '1h':
      return formatClock(iso, true)
    case '6h':
    case '24h':
      return formatClock(iso)
    case '7d':
      return `${formatShortDate(iso, language, false)} ${formatClock(iso)}`
    default: {
      const unhandled: never = range
      throw new Error(`Unhandled range: ${String(unhandled)}`)
    }
  }
}

const useElementWidth = () => {
  const [width, setWidth] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((node: HTMLElement | null) => {
    observer.current?.disconnect()
    if (node === null) return
    setWidth(node.getBoundingClientRect().width)
    observer.current = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(entry.contentRect.width)
    })
    observer.current.observe(node)
  }, [])
  return [ref, width] as const
}

type Press = { readonly id: number; readonly startX: number; readonly dragging: boolean }

export type ChartsBodyProps = {
  readonly series: ReadingSeries
  readonly reading: ReadingDto | null
  readonly limits: Limits | null
  readonly online: boolean
  /** Fixed crosshair point, for the `/ui` showcase. */
  readonly initialCrosshair?: string | null
  /** Fixed clock, for the `/ui` showcase. */
  readonly nowMs?: number
}

export function ChartsBody({
  series,
  reading,
  limits,
  online,
  initialCrosshair = null,
  nowMs,
}: ChartsBodyProps) {
  const { t, i18n } = useTranslation()
  const locale = currentLocale()
  const liveNow = useNow(series.range === '1h' && nowMs === undefined, LIVE_TICK_MS)
  const now = nowMs ?? liveNow
  const [groupRef, width] = useElementWidth()
  const group = useRef<HTMLDivElement | null>(null)
  const press = useRef<Press | null>(null)
  const suppressClick = useRef(false)
  const [crosshairT, setCrosshairT] = useState<string | null>(initialCrosshair)

  const { points, range, bucketS, faults } = series
  const domain = useMemo(() => xDomain(series, now), [series, now])
  const ticks = useMemo(
    () =>
      pickTicks(
        timeScale(domain, Math.max(width, 1))
          .ticks(4)
          .map((tick) => tick.getTime()),
      ),
    [domain, width],
  )
  const bands = useMemo(
    () =>
      Object.fromEntries(CHART_ORDER.map((metric) => [metric, bandsFor(metric, faults)])) as Record<
        ChartMetric,
        readonly FaultDto[]
      >,
    [faults],
  )
  const hasNight = useMemo(() => nightRuns(points, bucketS).length > 0, [points, bucketS])

  const bandLabel: BandLabel = useCallback(
    (fault) => {
      const time = (iso: string) =>
        range === '7d'
          ? `${formatShortDate(iso, i18n.language, false)} ${formatClock(iso)}`
          : formatClock(iso)
      return [
        ...(fault.demo ? [t('fault.demoPrefix')] : []),
        t(`faults.${fault.type}.title`),
        fault.clearedAt === null
          ? t('charts.bandOngoing', { started: time(fault.openedAt) })
          : t('charts.bandCleared', {
              started: time(fault.openedAt),
              cleared: time(fault.clearedAt),
            }),
      ].join(', ')
    },
    [range, t, i18n.language],
  )

  // The crosshair keeps its point while it still exists; else it hides (state transitions).
  const index = crosshairT === null ? -1 : points.findIndex((p) => p.t === crosshairT)
  const shown = index === -1 ? null : (points[index] ?? null)
  const x = timeScale(domain, width)
  const crosshairX = shown === null ? null : x(new Date(shown.t))

  const pointAt = (clientX: number): string | null => {
    const rect = group.current?.getBoundingClientRect()
    if (rect === undefined || width === 0) return null
    const i = nearestPoint(points, x.invert(clientX - rect.left).getTime())
    return points[i]?.t ?? null
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    press.current = { id: event.pointerId, startX: event.clientX, dragging: false }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = press.current
    if (current === null || current.id !== event.pointerId) return
    const dragging = current.dragging || Math.abs(event.clientX - current.startX) > DRAG_PX
    if (!dragging) return
    if (!current.dragging) {
      press.current = { ...current, dragging: true }
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    setCrosshairT(pointAt(event.clientX))
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (press.current?.id !== event.pointerId) return
    // A drag never ends in a navigation (AC-10).
    suppressClick.current = press.current.dragging
    press.current = null
  }
  // The browser took the press for a vertical scroll: no crosshair.
  const onPointerCancel = () => {
    press.current = null
  }
  const onClickCapture = (event: MouseEvent) => {
    if (!suppressClick.current) return
    suppressClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Escape') {
      setCrosshairT(null)
      return
    }
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    )
      return
    event.preventDefault()
    // Time runs left to right in both languages, so Left is always earlier.
    const next = stepIndex(index === -1 ? null : index, event.key, points.length)
    setCrosshairT(next === null ? null : (points[next]?.t ?? null))
  }
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setCrosshairT(null)
  }

  // A tap outside the charts hides the crosshair; a page scroll does not.
  useEffect(() => {
    if (crosshairT === null) return
    const outside = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node) || !group.current?.contains(event.target)) {
        setCrosshairT(null)
      }
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [crosshairT])

  const setGroup = useCallback(
    (node: HTMLDivElement | null) => {
      group.current = node
      groupRef(node)
    },
    [groupRef],
  )

  const rangeLong = t(`charts.rangeLong.${range}`)

  return (
    <div className="flex flex-col gap-3">
      {!online && (
        <p className="px-1 text-small text-muted-foreground">
          <Trans
            i18nKey="charts.updated"
            values={{ time: formatClock(series.to) }}
            components={bidiComponents}
          />
        </p>
      )}
      {series.faultsTruncated && (
        <p className="px-1 text-small text-muted-foreground">{t('charts.truncated')}</p>
      )}
      <Readout point={shown} range={range} locale={locale} />
      <div className="relative">
        <div
          ref={setGroup}
          role="group"
          tabIndex={0}
          aria-label={t('charts.groupLabel')}
          data-slot="chart-group"
          className="flex touch-pan-y flex-col gap-4 rounded-bar select-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onClickCapture={onClickCapture}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
        >
          {CHART_ORDER.map((metric, i) => {
            const summary = chartSummary(metric, points)
            const name = t(METRIC_NAME_KEY[metric])
            return (
              <ChartPanel
                key={metric}
                metric={metric}
                points={points}
                bucketS={bucketS}
                domain={domain}
                width={width}
                ticks={ticks}
                range={range}
                faults={bands[metric]}
                limit={limitFor(metric, limits)}
                locale={locale}
                linkOffline={i === 0}
                bandLabel={bandLabel}
                headerValue={headerValue(metric, range, points, reading)}
                crosshairX={crosshairX}
                ariaLabel={
                  summary === null
                    ? t('charts.summaryEmpty', { metric: name, range: rangeLong })
                    : t('charts.summary', {
                        metric: name,
                        range: rangeLong,
                        lo: formatValue(summary.lo, METRIC_UNIT[metric], locale),
                        hi: formatValue(summary.hi, METRIC_UNIT[metric], locale),
                      })
                }
                legend={
                  metric === 'lightPct' && hasNight ? (
                    <p className="flex items-center gap-2 px-1 text-small text-muted-foreground">
                      <span aria-hidden="true" className="size-3 rounded-part bg-surface-raised" />
                      {t('charts.night')}
                    </p>
                  ) : undefined
                }
              />
            )
          })}
        </div>
        {points.length === 0 && (
          <p className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 rounded-card bg-surface-raised px-4 py-3 text-center text-body text-muted-foreground">
            {t('charts.empty')}
          </p>
        )}
      </div>
    </div>
  )
}

/** The crosshair's time and every metric's average with its range, read politely (AC-10). */
function Readout({
  point,
  range,
  locale,
}: {
  readonly point: SeriesPoint | null
  readonly range: ChartRange
  readonly locale: Locale
}) {
  const { t, i18n } = useTranslation()
  return (
    <div aria-live="polite" data-slot="readout" className="min-h-[44px] px-1 text-small">
      {point !== null && (
        <p className="flex flex-wrap gap-x-3 gap-y-0.5">
          <bdi dir="ltr" className="font-semibold">
            {readoutTime(point.t, range, i18n.language)}
          </bdi>
          {CHART_ORDER.map((metric) => {
            const unit = METRIC_UNIT[metric]
            const stat = point[metric]
            return (
              <span key={metric} className="text-muted-foreground">
                {t(METRIC_NAME_KEY[metric])}{' '}
                <span className="text-foreground">
                  <Trans
                    i18nKey="charts.readoutValue"
                    values={{
                      avg: formatValue(stat.avg, unit, locale),
                      min: formatValue(stat.min, unit, locale),
                      max: formatValue(stat.max, unit, locale),
                    }}
                    components={bidiComponents}
                  />
                </span>
              </span>
            )
          })}
        </p>
      )}
    </div>
  )
}

export function ChartsLoading() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="px-1 text-body text-muted-foreground">
        {t('charts.loading')}
      </p>
      {CHART_ORDER.map((metric) => (
        <div key={metric} className="flex flex-col gap-1.5" aria-hidden="true">
          <Skeleton size="label" className="ms-1" />
          <span
            data-slot="skeleton"
            className="block rounded-bar bg-surface-raised"
            style={{ height: PLOT_HEIGHT }}
          />
        </div>
      ))}
    </div>
  )
}

export function ChartsError({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <p role="alert" className="text-title font-medium">
        {t('charts.error')}
      </p>
      <Button variant="secondary" onClick={onRetry}>
        {t('charts.retry')}
      </Button>
    </div>
  )
}
