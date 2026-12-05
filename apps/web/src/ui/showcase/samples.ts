import { GOLDEN_LIMITS, type FaultDto } from '@solar/shared'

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
