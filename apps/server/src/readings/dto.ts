// Database rows to the shared app payloads (spec 0002, "API surface").
import {
  decodeFaultMask,
  metricUnitOf,
  roundTo,
  severityOf,
  wattage,
  type FaultDto,
  type ReadingDto,
} from '@solar/shared'
import type { FaultRow, ReadingRow } from '../db/schema.ts'

const iso = (date: Date): string => date.toISOString()
const isoOrNull = (date: Date | null): string | null => (date === null ? null : iso(date))

export const toFaultDto = (row: FaultRow): FaultDto => ({
  id: row.id,
  type: row.type,
  demo: row.demo,
  severity: severityOf(row.type),
  metricUnit: metricUnitOf(row.type),
  triggerValue: row.triggerValue,
  limitValue: row.limitValue,
  worstValue: row.worstValue,
  detectedAt: iso(row.detectedAt),
  openedAt: iso(row.openedAt),
  pushSentAt: isoOrNull(row.pushSentAt),
  clearedAt: isoOrNull(row.clearedAt),
})

export const toReadingDto = (row: ReadingRow): ReadingDto => ({
  id: row.id,
  receivedAt: iso(row.receivedAt),
  voltageV: row.voltageV,
  currentA: row.currentA,
  wattageW: roundTo(wattage(row.voltageV, row.currentA), 2),
  tempC: row.tempC,
  lightPct: row.lightPct,
  dustPct: row.dustPct,
  dark: row.dark,
  demo: row.demo,
  faultTypes: [...decodeFaultMask(row.faultMask)],
})
