// The ESP32 to server body, `POST /api/readings`, version 1 (spec 0002, "HTTPS body").
// The firmware must match this field for field.
import { z } from 'zod'
import {
  FAULT_MASK_MAX,
  FLAGS_MAX,
  PROTOCOL_VERSION,
  countBits,
  decodeFaultMask,
  type BoardFaultType,
} from '../faults/faults'
import { BoardLimitsSchema } from '../limits/limits'

export const SEQ_MAX = 4_294_967_295
/** Ages are capped by the Uno at 86 399 999 ms; the ESP32's hold time may add a little. */
export const AGE_MS_MAX = 86_400_000
export const RAW_COUNT_MAX = 1023

const rawCount = z.number().int().min(0).max(RAW_COUNT_MAX)

/** Known limit keys only. Unknown keys are stripped (Zod objects strip by default). */
export const LimitsSchema = z.object({
  ot: z.number().optional(),
  pc: z.number().optional(),
  lo: z.number().optional(),
  sh: z.number().optional(),
  dk: z.number().optional(),
})
export type Limits = z.infer<typeof LimitsSchema>

export const ReadingPostSchema = z
  .object({
    v: z.literal(PROTOCOL_VERSION),
    /** 8 lowercase hex chars, fresh on ESP32 boot and whenever the Uno's seq goes down. */
    sessionId: z.string().regex(/^[0-9a-f]{8}$/),
    seq: z.number().int().min(1).max(SEQ_MAX),
    flags: z.number().int().min(0).max(FLAGS_MAX),
    faultMask: z.number().int().min(0).max(FAULT_MASK_MAX),
    /** One age per set bit, lowest bit first. */
    faultAgesMs: z.array(z.number().int().min(0).max(AGE_MS_MAX)),
    voltageV: z.number().min(0).max(30),
    currentA: z.number().min(0).max(10),
    tempC: z.number().min(-40).max(125),
    lightPct: z.number().min(0).max(100),
    dustPct: z.number().min(0).max(100),
    raw: z.object({
      voltage: rawCount,
      current: rawCount,
      temp: rawCount,
      light: rawCount,
      dust: rawCount,
    }),
    /** Left out until the first config line arrives; an omitted value never erases saved limits. */
    limits: LimitsSchema.optional(),
  })
  .refine((body) => body.faultAgesMs.length === countBits(body.faultMask), {
    path: ['faultAgesMs'],
    message: 'faultAgesMs must hold one age per set bit in faultMask',
  })
export type ReadingPost = z.infer<typeof ReadingPostSchema>

export const ReadingPostResponseSchema = z.object({
  ok: z.literal(true),
  duplicate: z.boolean(),
  /** The limits set from the app, only while the board's report differs (spec 0014, AC-5). */
  limits: BoardLimitsSchema.optional(),
})
export type ReadingPostResponse = z.infer<typeof ReadingPostResponseSchema>

export const ReadingPostErrorSchema = z.object({
  ok: z.literal(false),
  error: z.literal('invalid_reading'),
  issues: z.array(
    z.object({ path: z.array(z.union([z.string(), z.number()])), message: z.string() }),
  ),
})
export type ReadingPostError = z.infer<typeof ReadingPostErrorSchema>

/** The sensor values a fault metric can be read from. */
export type MetricSource = Pick<ReadingPost, 'voltageV' | 'currentA' | 'tempC' | 'lightPct'>

/** Wattage, V × A. Never stored; derived wherever it is needed. */
export const wattage = (voltageV: number, currentA: number): number => voltageV * currentA

export { roundTo } from '../round'

/** The value a board fault watches in a reading (`trigger_value`, `worst_value`). */
export const metricValue = (type: BoardFaultType, reading: MetricSource): number => {
  switch (type) {
    case 'overheat':
      return reading.tempC
    case 'low_output':
      return wattage(reading.voltageV, reading.currentA)
    case 'panel_cut':
      return reading.voltageV
    case 'shading':
      return reading.lightPct
    default: {
      const unhandled: never = type
      throw new Error(`Unhandled fault type: ${String(unhandled)}`)
    }
  }
}

/** `detected_at` = server receive time minus the age the board sent. */
export const detectedAt = (receivedAt: Date, ageMs: number): Date =>
  new Date(receivedAt.getTime() - ageMs)

/** Pairs each set fault bit with its age, lowest bit first. */
export const activeFaults = (
  body: Pick<ReadingPost, 'faultMask' | 'faultAgesMs'>,
): readonly { readonly type: BoardFaultType; readonly ageMs: number }[] =>
  decodeFaultMask(body.faultMask).map((type, i) => ({
    type,
    ageMs: body.faultAgesMs[i] ?? 0,
  }))
