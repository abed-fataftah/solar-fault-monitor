import { GOLDEN_LIMITS, type FaultDto, type ReadingSeries, type SeriesPoint } from '@solar/shared'

// Showcase data (spec 0004): the spec 0002 golden reading and sample faults.
// Times come from local dates, so they show 14:32 on any machine.
const at = (hours: number, minutes: number): string =>
  new Date(2026, 11, 2, hours, minutes).toISOString()

/** The spec 0002 golden reading (`GOLDEN_READINGS[0]` in shared), as the tiles show it. */
export const reading = {
  voltageV: 12.38,
  currentA: 0.815,
  wattageW: 10.09,
  tempC: 64.2,
  lightPct: 80,
} as const

const base = {
  demo: false,
  pushSentAt: null,
  clearedAt: null,
} as const

export const overheatOpen: FaultDto = {
  ...base,
  id: 1,
  type: 'overheat',
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 64.2,
  limitValue: GOLDEN_LIMITS.ot ?? null,
  worstValue: 64.2,
  detectedAt: at(14, 32),
  openedAt: at(14, 32),
}

export const shadingOpen: FaultDto = {
  ...base,
  id: 2,
  type: 'shading',
  severity: 'warning',
  metricUnit: '%',
  triggerValue: 24,
  limitValue: GOLDEN_LIMITS.sh ?? null,
  worstValue: 24,
  detectedAt: at(15, 10),
  openedAt: at(15, 10),
}

export const overheatCleared: FaultDto = { ...overheatOpen, id: 3, clearedAt: at(14, 35) }

export const panelCutDemo: FaultDto = {
  ...base,
  id: 4,
  type: 'panel_cut',
  demo: true,
  severity: 'critical',
  metricUnit: 'V',
  triggerValue: 0.4,
  limitValue: GOLDEN_LIMITS.pc ?? null,
  worstValue: 0.4,
  detectedAt: at(16, 2),
  openedAt: at(16, 2),
}

/** No limit known yet: shows the `causeNoLimit` line. */
export const lowOutputNoLimit: FaultDto = {
  ...base,
  id: 5,
  type: 'low_output',
  severity: 'warning',
  metricUnit: 'W',
  triggerValue: 1.2,
  limitValue: null,
  worstValue: 1.2,
  detectedAt: at(16, 20),
  openedAt: at(16, 20),
}

export const offlineOpen: FaultDto = {
  ...base,
  id: 6,
  type: 'offline',
  severity: 'critical',
  metricUnit: 's',
  triggerValue: 34,
  limitValue: 30,
  worstValue: 34,
  detectedAt: at(16, 40),
  openedAt: at(16, 40),
}

export const OFFLINE_SECONDS = 34

/** The last reading time a stale tile shows ("at 14:33:05"). */
export const staleAt = new Date(2026, 11, 2, 14, 33, 5).toISOString()

// History rows (spec 0010, AC-12).
export const panelCutDemoCleared: FaultDto = { ...panelCutDemo, id: 8, clearedAt: at(16, 4) }

/** Cleared on the next local day: the clear time carries its date. */
export const overheatNextDay: FaultDto = {
  ...overheatOpen,
  id: 9,
  detectedAt: at(23, 50),
  openedAt: at(23, 50),
  clearedAt: new Date(2026, 11, 3, 0, 14).toISOString(),
}

/** With a delivered alert, for the details list. */
export const overheatSent: FaultDto = { ...overheatCleared, id: 10, pushSentAt: at(14, 32) }

/** One local day apart: two day groups in the list. */
export const historyList: readonly FaultDto[] = [
  panelCutDemo,
  shadingOpen,
  {
    ...overheatCleared,
    id: 11,
    openedAt: new Date(2026, 11, 1, 9, 0).toISOString(),
    clearedAt: new Date(2026, 11, 1, 9, 30).toISOString(),
  },
]

/** The showcase's "now", so the list shows Today and Yesterday on any day. */
export const historyNow = new Date(2026, 11, 2, 18, 0)

// ---- Charts (spec 0013, AC-13): one hour with a gap, a lone dot, a night
// run, and a critical, a warning, a demo and an offline band.

const chartTo = new Date(2026, 11, 2, 15, 0).getTime()
const chartFrom = chartTo - 3_600_000
const chartAt = (minute: number): string => new Date(chartFrom + minute * 60_000).toISOString()

const chartStat = (avg: number, spread: number) => ({
  avg: Math.round(avg * 100) / 100,
  min: Math.round((avg - spread) * 100) / 100,
  max: Math.round((avg + spread) * 100) / 100,
})

const chartPoint = (i: number): SeriesPoint => {
  const minute = i / 4
  const temp = 38 + 22 * Math.exp(-(((minute - 28) / 7) ** 2)) + Math.sin(i / 5)
  const volt = minute > 50 && minute < 53 ? 0.4 : 12.3 + Math.sin(i / 9) * 0.15
  const watt = volt * (minute > 8 && minute < 14 ? 0.12 : 0.8 + Math.sin(i / 11) * 0.05)
  const light = minute < 6 ? 6 : minute > 8 && minute < 14 ? 22 : 78 + Math.sin(i / 7) * 4
  return {
    t: new Date(chartFrom + i * 15_000).toISOString(),
    n: 3,
    voltageV: chartStat(volt, 0.05),
    wattageW: chartStat(watt, 0.3),
    tempC: chartStat(temp, 0.4),
    lightPct: chartStat(light, 1.5),
    darkShare: minute < 6 ? 1 : 0,
  }
}

// A 4 minute gap (offline), then one lone bucket, then the line again.
const chartIndexes = Array.from({ length: 240 }, (_, i) => i).filter(
  (i) => !((i > 160 && i < 178) || (i > 178 && i < 182)),
)

const chartFault = (id: number, over: Partial<FaultDto>): FaultDto => ({
  ...base,
  id,
  type: 'overheat',
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 60.4,
  limitValue: 60,
  worstValue: 61.2,
  detectedAt: chartAt(26),
  openedAt: chartAt(26),
  clearedAt: chartAt(31),
  ...over,
})

export const chartSeries: ReadingSeries = {
  range: '1h',
  bucketS: 15,
  from: new Date(chartFrom).toISOString(),
  to: new Date(chartTo).toISOString(),
  points: chartIndexes.map(chartPoint),
  faults: [
    chartFault(101, {}),
    chartFault(102, {
      type: 'low_output',
      severity: 'warning',
      metricUnit: 'W',
      triggerValue: 1.4,
      limitValue: 2.5,
      worstValue: 1.2,
      detectedAt: chartAt(9),
      openedAt: chartAt(9),
      clearedAt: chartAt(14),
    }),
    chartFault(103, {
      type: 'panel_cut',
      demo: true,
      metricUnit: 'V',
      triggerValue: 0.4,
      limitValue: 1,
      worstValue: 0.4,
      detectedAt: chartAt(50),
      openedAt: chartAt(50),
      clearedAt: chartAt(53),
    }),
    chartFault(104, {
      type: 'offline',
      metricUnit: 's',
      triggerValue: 30,
      limitValue: 30,
      worstValue: 30,
      detectedAt: chartAt(40.5),
      openedAt: chartAt(40.5),
      clearedAt: chartAt(44.5),
    }),
  ],
  faultsTruncated: false,
}

export const chartNow = chartTo
export const chartCrosshair = chartPoint(112).t
export const chartLimits = GOLDEN_LIMITS

export const emptyChartSeries: ReadingSeries = {
  ...chartSeries,
  points: [],
  faults: [chartSeries.faults[0] as FaultDto],
}
