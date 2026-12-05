// One chart of the Charts tab (spec 0013, AC-5 to AC-8, AC-12, AC-13): the
// min to max area, the average line with its gaps and dots, the fault bands
// as links, the limit line, night shading and the time axis. The static layer
// is memoised, so moving the crosshair redraws only the crosshair.
import {
  faultUrl,
  formatValue,
  type ChartMetric,
  type ChartRange,
  type FaultDto,
  type Locale,
  type SeriesPoint,
} from '@solar/shared'
import { scaleLinear } from 'd3-scale'
import { area, line } from 'd3-shape'
import { memo, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { cn } from '@/ui/cn'
import { METRIC_NAME_KEY, tickLabel, timeScale } from './chart-axis'
import {
  METRIC_UNIT,
  bandPixels,
  bandSpan,
  nightRuns,
  splitSegments,
  yDomain,
  type XDomain,
} from './series-model'

export const PLOT_HEIGHT = 112
const AXIS_HEIGHT = 22
const SVG_HEIGHT = PLOT_HEIGHT + AXIS_HEIGHT
/** Time runs left to right in both languages (AC-5); React's SVG types leave out `dir`. */
const PLOT_DIR = { dir: 'ltr' } as const
/** Room above the top of the y domain for the limit label. */
const TOP_PAD = 6

type BandTone = 'critical' | 'warning' | 'offline'

const bandTone = (fault: FaultDto): BandTone =>
  fault.type === 'offline' ? 'offline' : fault.severity

// Low opacity severity fills; offline takes the offline badge's colours.
const BAND_FILL: Readonly<Record<BandTone, string>> = {
  critical: 'fill-glow-critical/20',
  warning: 'fill-glow-warning/20',
  offline: 'fill-critical stroke-border-critical',
}

export type BandLabel = (fault: FaultDto) => string

export type ChartPlotProps = {
  readonly metric: ChartMetric
  readonly points: readonly SeriesPoint[]
  readonly bucketS: number
  readonly domain: XDomain
  readonly width: number
  readonly ticks: readonly number[]
  readonly range: ChartRange
  readonly faults: readonly FaultDto[]
  readonly limit: number | null
  readonly locale: Locale
  /** Offline bands on the lower charts are copies: hidden and not focusable (AC-6). */
  readonly linkOffline: boolean
  readonly bandLabel: BandLabel
  readonly ariaLabel: string
}

/** The static layer: recomputed only when the series, size, limits or language change. */
export const ChartPlot = memo(function ChartPlot({
  metric,
  points,
  bucketS,
  domain,
  width,
  ticks,
  range,
  faults,
  limit,
  locale,
  linkOffline,
  bandLabel,
  ariaLabel,
}: ChartPlotProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const x = timeScale(domain, width)
  const [lo, hi] = yDomain(metric, points, limit)
  const y = scaleLinear().domain([lo, hi]).range([PLOT_HEIGHT, TOP_PAD]).clamp(true)
  const xOf = (point: SeriesPoint) => x(new Date(point.t))

  const segments = splitSegments(points, bucketS)
  const avgLine = line<SeriesPoint>()
    .x(xOf)
    .y((p) => y(p[metric].avg))
  const band = area<SeriesPoint>()
    .x(xOf)
    .y0((p) => y(p[metric].min))
    .y1((p) => y(p[metric].max))
  const night = metric === 'lightPct' ? nightRuns(points, bucketS) : []

  const open = (fault: FaultDto) => (event: MouseEvent) => {
    event.preventDefault()
    void navigate(faultUrl(fault.id), { state: { from: 'charts' } })
  }

  return (
    <svg
      {...PLOT_DIR}
      role="img"
      aria-label={ariaLabel}
      width={width}
      height={SVG_HEIGHT}
      className="block overflow-visible [direction:ltr]"
    >
      <rect
        x={0}
        y={0}
        width={width}
        height={PLOT_HEIGHT}
        className="fill-card"
        pointerEvents="none"
      />
      <g aria-hidden="true" pointerEvents="none">
        {night.map((run) => {
          const x0 = Math.max(0, x(new Date(run.start)))
          const x1 = Math.min(width, x(new Date(run.end)))
          return x1 > x0 ? (
            <rect
              key={run.start}
              data-slot="night"
              x={x0}
              y={0}
              width={x1 - x0}
              height={PLOT_HEIGHT}
              className="fill-surface-raised"
            />
          ) : null
        })}
      </g>

      {/* Later faults draw on top, so they win the tap where tap areas overlap. */}
      <g>
        {faults.map((fault) => {
          const span = bandSpan(fault, domain)
          if (span === null) return null
          const px = bandPixels(x(new Date(span.start)), x(new Date(span.end)))
          const tone = bandTone(fault)
          const shapes = (
            <>
              <rect
                x={px.tapX}
                y={0}
                width={px.tapWidth}
                height={PLOT_HEIGHT}
                className="fill-transparent"
              />
              <rect
                data-slot="band"
                data-tone={tone}
                data-demo={fault.demo || undefined}
                x={px.drawX}
                y={0}
                width={px.drawWidth}
                height={PLOT_HEIGHT}
                strokeDasharray={fault.demo ? '4 3' : undefined}
                className={cn(BAND_FILL[tone], fault.demo && 'stroke-demo-dashed')}
              />
              <rect
                x={px.drawX - 2}
                y={1}
                width={px.drawWidth + 4}
                height={PLOT_HEIGHT - 2}
                strokeWidth={2}
                className="fill-none stroke-transparent group-focus-visible:stroke-ring"
              />
            </>
          )
          const copy = fault.type === 'offline' && !linkOffline
          return copy ? (
            <g key={fault.id} aria-hidden="true" className="cursor-pointer" onClick={open(fault)}>
              {shapes}
            </g>
          ) : (
            <a
              key={fault.id}
              href={faultUrl(fault.id)}
              aria-label={bandLabel(fault)}
              onClick={open(fault)}
              className="group cursor-pointer outline-none"
            >
              {shapes}
            </a>
          )
        })}
      </g>

      <g aria-hidden="true" pointerEvents="none">
        {segments.map((segment) =>
          segment.length === 1 ? (
            <circle
              key={segment[0]?.t}
              data-slot="dot"
              cx={xOf(segment[0] as SeriesPoint)}
              cy={y((segment[0] as SeriesPoint)[metric].avg)}
              r={2.5}
              className="fill-ring"
            />
          ) : (
            <g key={segment[0]?.t}>
              <path d={band(segment as SeriesPoint[]) ?? ''} className="fill-ring/15" />
              <path
                data-slot="line"
                d={avgLine(segment as SeriesPoint[]) ?? ''}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className="fill-none stroke-ring"
              />
            </g>
          ),
        )}

        {limit !== null && (
          <g data-slot="limit">
            <line
              x1={0}
              x2={width}
              y1={y(limit)}
              y2={y(limit)}
              strokeDasharray="5 4"
              strokeWidth={1}
              className="stroke-muted-foreground"
            />
            <text
              x={width - 4}
              y={Math.max(12, y(limit) - 4)}
              // The label reads in the page's language; in Arabic its start is the right edge.
              textAnchor={locale === 'ar' ? 'start' : 'end'}
              className={cn(
                'fill-muted-foreground text-micro',
                locale === 'ar' && '[direction:rtl]',
              )}
            >
              {t('charts.limit', { value: formatValue(limit, METRIC_UNIT[metric], locale) })}
            </text>
          </g>
        )}

        {ticks.map((tick) => {
          const tx = Math.min(width - 20, Math.max(20, x(new Date(tick))))
          return (
            <text
              key={tick}
              x={tx}
              y={PLOT_HEIGHT + 16}
              textAnchor="middle"
              className="fill-subtle text-micro"
            >
              {tickLabel(tick, range, i18n.language)}
            </text>
          )
        })}
      </g>
    </svg>
  )
})

export type ChartPanelProps = Omit<ChartPlotProps, 'ariaLabel'> & {
  readonly headerValue: number | null
  /** Pixel x of the crosshair, or null when hidden. */
  readonly crosshairX: number | null
  readonly ariaLabel: string
  readonly legend?: ReactNode
}

/** A chart with its header: the metric's name and value, then the plot (AC-3). */
export function ChartPanel({ headerValue, crosshairX, legend, ...plot }: ChartPanelProps) {
  const { t } = useTranslation()
  return (
    <section data-slot="chart" className="flex flex-col gap-1.5">
      <header className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-label font-medium text-muted-foreground">
          {t(METRIC_NAME_KEY[plot.metric])}
        </h2>
        <span className="text-card font-semibold">
          {headerValue === null ? (
            '—'
          ) : (
            <bdi dir="ltr">{formatValue(headerValue, METRIC_UNIT[plot.metric], plot.locale)}</bdi>
          )}
        </span>
      </header>
      <div className="relative overflow-hidden rounded-bar">
        {plot.width > 0 && <ChartPlot {...plot} />}
        {crosshairX !== null && (
          <span
            data-slot="crosshair"
            aria-hidden="true"
            className="pointer-events-none absolute top-0 w-px bg-foreground"
            style={{ left: crosshairX, height: PLOT_HEIGHT }}
          />
        )}
      </div>
      {legend}
    </section>
  )
}
