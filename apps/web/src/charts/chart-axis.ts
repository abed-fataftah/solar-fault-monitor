// The time axis every chart shares, and each chart's name key (spec 0013, AC-5).
import type { ChartMetric, ChartRange } from '@solar/shared'
import { scaleTime } from 'd3-scale'
import { formatClock, formatShortDate } from '@/ui/format'
import type { XDomain } from './series-model'

/** The i18n key of each chart's metric name (shared with the Live tiles). */
export const METRIC_NAME_KEY = {
  voltageV: 'metrics.voltage',
  wattageW: 'metrics.wattage',
  tempC: 'metrics.temperature',
  lightPct: 'metrics.light',
} as const satisfies Readonly<Record<ChartMetric, string>>

/** The x scale every chart shares: time to pixels, left to right in both languages. */
export const timeScale = (domain: XDomain, width: number) =>
  scaleTime<number>()
    .domain([new Date(domain[0]), new Date(domain[1])])
    .range([0, width])

/** Tick label: `HH:mm`, or the short date on 7 d (AC-5). */
export const tickLabel = (ms: number, range: ChartRange, language: string): string => {
  const iso = new Date(ms).toISOString()
  return range === '7d' ? formatShortDate(iso, language, false) : formatClock(iso)
}
