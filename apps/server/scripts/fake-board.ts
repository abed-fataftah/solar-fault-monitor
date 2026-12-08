// Fake board (spec 0005, AC-15; spec 0008, AC-12; spec 0009, AC-11): plays one scripted fault
// story against the server the way the Uno and ESP32 would, so you can work on
// the server, the app and push with no hardware on the desk.
//
//   corepack pnpm fake-board                       the overheat story
//   corepack pnpm fake-board --scenario shading    another story (see SCENARIO_NAMES)
//   corepack pnpm fake-board --scenario demo       the demo button cycle
//   corepack pnpm fake-board --loop                repeat it until you stop it
//
// Reads FAKE_BOARD_URL (default http://localhost:8787) and DEVICE_KEY from
// apps/server/.env. Every body is built from a real `R` line through the
// shared parseSerialLine and toReadingPost, the same contract as the ESP32.
//
// The scenarios are scripts, not a copy of the Uno rules: the Unity tests in
// firmware/uno prove the rules, this proves the server and the app. The frames
// still follow the rules, so the values always match the bits.
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import {
  API_ROUTES,
  BOARD_DEFAULT_LIMITS,
  BOARD_FAULT_BITS,
  FLAG_BITS,
  OVERHEAT_CLEAR_GAP_C,
  checksum,
  parseSerialLine,
  toReadingPost,
  type BoardFaultType,
  type Limits,
  type ReadingLine,
} from '@solar/shared'
import { z } from 'zod'

const EnvSchema = z.object({
  FAKE_BOARD_URL: z.url().default('http://localhost:8787'),
  DEVICE_KEY: z.string().min(32, 'DEVICE_KEY must be at least 32 characters'),
})

/**
 * The board's defaults, from the shared limits that `limits-drift.test.ts`
 * holds equal to firmware/uno/include/limits.h, so the fake board never drifts.
 */
const OVERHEAT_C = BOARD_DEFAULT_LIMITS.ot
const FAULT_CONFIRM_READINGS = 3
const FAULT_MIN_OPEN_MS = 10_000
export const LIMITS: Limits = { ...BOARD_DEFAULT_LIMITS, pc: 1, dk: 10 }

const POST_EVERY_S = 5
const TICK_MS = 1000
const DUST_PCT = 12

/** Raw count conversions, the inverse of firmware/uno/src/conversions.h. */
const ADC_MAX = 1023
const ADC_VREF_V = 5
const VOLT_DIVIDER = 5
const ACS_ZERO_RAW = 512
const ACS_V_PER_A = 0.1
const LIGHT_RAW_DARK = 1000
const LIGHT_RAW_BRIGHT = 100
const RAW_DUST = 120

export const SCENARIO_NAMES = [
  'overheat',
  'shading',
  'night',
  'low',
  'cut',
  'mixed',
  'offline',
  'demo',
] as const
export type ScenarioName = (typeof SCENARIO_NAMES)[number]

type Values = {
  readonly tempC: number
  readonly voltageV: number
  readonly currentA: number
  readonly lightPct: number
}

/** One 1 s reading as the Uno would decide it. */
export type Frame = Values & {
  readonly mask: number
  readonly flags: number
  /** One age per set bit of `mask`, in bit order. */
  readonly agesMs: readonly number[]
  /** True while the board is unplugged: nothing is posted. */
  readonly silent: boolean
}

type Draft = Omit<Frame, 'agesMs'>

export const faultBit = (type: BoardFaultType): number => 1 << BOARD_FAULT_BITS.indexOf(type)

const OVERHEAT = faultBit('overheat')
const LOW_OUTPUT = faultBit('low_output')
const PANEL_CUT = faultBit('panel_cut')
const SHADING = faultBit('shading')
const DARK = FLAG_BITS.dark
const DEMO = FLAG_BITS.demo

const NORMAL: Values = { tempC: 31, voltageV: 12.41, currentA: 0.832, lightPct: 80 }
const HOT: Values = { ...NORMAL, tempC: 55 }
const SHADED: Values = { ...NORMAL, lightPct: 22 }
const CUPPED: Values = { ...NORMAL, lightPct: 4 }
const CUT: Values = { ...NORMAL, voltageV: 0, currentA: 0 }
/** The `low` story's healthy panel (9 V x 0.6 A = 5.4 W) and covered panel (6 V x 0.2 A = 1.2 W). */
const LOW_HEALTHY: Values = { ...NORMAL, voltageV: 9, currentA: 0.6 }
const LOW_COVERED: Values = { ...NORMAL, voltageV: 6, currentA: 0.2 }
/** The `mixed` story's weak panel: 9 V x 0.2 A = 1.8 W. */
const WEAK: Values = { ...NORMAL, voltageV: 9, currentA: 0.2 }

/** Bits that are on from the 3rd second of a segment, like every Uno rule. */
const fromThird = (second: number, bits: number): number =>
  second >= FAULT_CONFIRM_READINGS - 1 ? bits : 0

/** `seconds` frames of the same values; `mask` and `flags` may depend on the second. */
const hold = (
  seconds: number,
  values: Values,
  bits: { readonly mask?: (s: number) => number; readonly flags?: (s: number) => number } = {},
  silent = false,
): readonly Draft[] =>
  Array.from({ length: seconds }, (_, s) => ({
    ...values,
    mask: bits.mask?.(s) ?? 0,
    flags: bits.flags?.(s) ?? 0,
    silent,
  }))

/** Each set bit's age counts from the first frame it was set (spec 0008, AC-12). */
export const withAges = (drafts: readonly Draft[]): readonly Frame[] =>
  drafts.reduce<{ readonly frames: readonly Frame[]; readonly since: readonly number[] }>(
    (acc, draft, i) => {
      const previousMask = acc.frames.at(-1)?.mask ?? 0
      const since = BOARD_FAULT_BITS.map((_, bit) => {
        const mask = 1 << bit
        if ((draft.mask & mask) === 0) return -1
        return (previousMask & mask) === 0 ? i : (acc.since[bit] ?? i)
      })
      const agesMs = since.filter((first) => first >= 0).map((first) => (i - first) * TICK_MS)
      return { frames: [...acc.frames, { ...draft, agesMs }], since }
    },
    { frames: [], since: [] },
  ).frames

type Tracker = {
  readonly aboveCount: number
  readonly firstAboveMs: number
  readonly open: boolean
  readonly openedMs: number
}

const TRACKER_START: Tracker = { aboveCount: 0, firstAboveMs: 0, open: false, openedMs: 0 }

/** The Uno's overheat rule (spec 0005, "Uno overheat rule"), one step per reading. */
export const stepOverheat = (
  prev: Tracker,
  tempC: number,
  nowMs: number,
): { readonly next: Tracker; readonly ageMs: number | null } => {
  if (prev.open) {
    const clears =
      tempC <= OVERHEAT_C - OVERHEAT_CLEAR_GAP_C && nowMs - prev.openedMs >= FAULT_MIN_OPEN_MS
    return clears
      ? { next: TRACKER_START, ageMs: null }
      : { next: prev, ageMs: nowMs - prev.firstAboveMs }
  }
  if (tempC < OVERHEAT_C) return { next: TRACKER_START, ageMs: null }
  const aboveCount = prev.aboveCount + 1
  const firstAboveMs = aboveCount === 1 ? nowMs : prev.firstAboveMs
  return aboveCount >= FAULT_CONFIRM_READINGS
    ? {
        next: { aboveCount, firstAboveMs, open: true, openedMs: nowMs },
        ageMs: nowMs - firstAboveMs,
      }
    : { next: { ...prev, aboveCount, firstAboveMs }, ageMs: null }
}

/** `from` to `to` inclusive, by `step` (negative counts down). */
const range = (from: number, to: number, step: number): readonly number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step)

/** One temperature per second: normal, warming, holding, cooling, normal. */
export const timeline = (): readonly number[] => [
  ...Array<number>(15).fill(31),
  ...range(32, 58, 1),
  ...Array<number>(20).fill(58),
  ...range(57, 44, -1),
  ...Array<number>(10).fill(31),
]

/** Seconds each demo step is held in the `demo` story (above the Uno's 10 s minimum). */
const DEMO_STEP_S = 15

/** One demo button step: only `bit`, with the demo flag, on normal values (spec 0009, AC-11). */
const demoStep = (bit: number): readonly Draft[] =>
  hold(DEMO_STEP_S, NORMAL, { mask: () => bit, flags: () => DEMO })

/** The original story (spec 0005), unchanged: the overheat age comes from the Uno rule. */
const overheatFrames = (): readonly Frame[] =>
  timeline().reduce<{ readonly tracker: Tracker; readonly frames: readonly Frame[] }>(
    (acc, tempC, second) => {
      const { next, ageMs } = stepOverheat(acc.tracker, tempC, second * TICK_MS)
      const frame: Frame = {
        tempC,
        voltageV: 12.41,
        currentA: 0.832,
        lightPct: 78,
        mask: ageMs === null ? 0 : OVERHEAT,
        flags: 0,
        agesMs: ageMs === null ? [] : [ageMs],
        silent: false,
      }
      return { tracker: next, frames: [...acc.frames, frame] }
    },
    { tracker: TRACKER_START, frames: [] },
  ).frames

/** Each story, second by second (spec 0008, "Fake board"). */
export const scenarioFrames = (name: ScenarioName): readonly Frame[] => {
  switch (name) {
    case 'overheat':
      return overheatFrames()
    case 'shading':
      // Bright, then a sheet: shading from the 3rd s; light back to 80 clears it at once.
      return withAges([
        ...hold(15, NORMAL),
        ...hold(20, SHADED, { mask: (s) => fromThird(s, SHADING) }),
        ...hold(10, NORMAL),
      ])
    case 'night':
      // A cup over the LDR: dark from the 3rd s, never a fault; off 3 s after the cup lifts.
      return withAges([
        ...hold(10, NORMAL),
        ...hold(20, CUPPED, { flags: (s) => fromThird(s, DARK) }),
        ...hold(10, NORMAL, { flags: (s) => (s < FAULT_CONFIRM_READINGS - 1 ? DARK : 0) }),
      ])
    case 'low':
      // A cover over the panel only: the LDR stays bright, the power drops.
      return withAges([
        ...hold(15, LOW_HEALTHY),
        ...hold(20, LOW_COVERED, { mask: (s) => fromThird(s, LOW_OUTPUT) }),
        ...hold(10, LOW_HEALTHY),
      ])
    case 'cut':
      return withAges([
        ...hold(15, NORMAL),
        ...hold(20, CUT, { mask: (s) => fromThird(s, PANEL_CUT) }),
        ...hold(10, NORMAL),
      ])
    case 'mixed':
      // Overheat and shading together, both clear; then low output, then a cut.
      // Low output has been open far longer than its 10 s minimum when the cut
      // opens, so it clears on that same reading and one cause stays (AC-6).
      return withAges([
        ...hold(10, NORMAL),
        ...hold(
          20,
          { ...HOT, lightPct: SHADED.lightPct },
          {
            mask: (s) => fromThird(s, OVERHEAT | SHADING),
          },
        ),
        ...hold(15, NORMAL),
        ...hold(15, WEAK, { mask: (s) => fromThird(s, LOW_OUTPUT) }),
        ...hold(15, CUT, {
          mask: (s) => (s < FAULT_CONFIRM_READINGS - 1 ? LOW_OUTPUT : PANEL_CUT),
        }),
        ...hold(10, NORMAL),
      ])
    case 'offline':
      // The ESP32 unplugged: 40 s with no posts at all, then back.
      return withAges([...hold(15, NORMAL), ...hold(40, NORMAL, {}, true), ...hold(15, NORMAL)])
    case 'demo':
      // The demo button (spec 0009): one fault at a time with the demo flag, on
      // normal values. No handover frames: the board starts with no fault open,
      // so the mask goes straight from 0 to overheat and from panel cut to 0.
      return withAges([
        ...hold(10, NORMAL),
        ...demoStep(OVERHEAT),
        ...demoStep(SHADING),
        ...demoStep(LOW_OUTPUT),
        ...demoStep(PANEL_CUT),
        ...hold(10, NORMAL),
      ])
    default: {
      const unknown: never = name
      throw new Error(`unknown scenario ${String(unknown)}`)
    }
  }
}

/**
 * Like the ESP32 (spec 0003): every 5 s, right away when `{mask, flags}`
 * changes, and as soon as it is back after being unplugged. Never while silent.
 */
export const shouldPost = (frames: readonly Frame[], second: number): boolean => {
  const frame = frames[second]
  if (frame === undefined || frame.silent) return false
  const previous = frames[second - 1]
  if (previous === undefined) return true
  return (
    second % POST_EVERY_S === 0 ||
    previous.silent ||
    frame.mask !== previous.mask ||
    frame.flags !== previous.flags
  )
}

const clampRaw = (raw: number): number => Math.min(ADC_MAX, Math.max(0, Math.round(raw)))

/** An `R` line exactly as the Uno prints it, checksum included. */
export const readingLine = (seq: number, frame: Frame): string => {
  const raw = [
    clampRaw((frame.voltageV * ADC_MAX) / ADC_VREF_V / VOLT_DIVIDER),
    clampRaw(ACS_ZERO_RAW + (frame.currentA * ACS_V_PER_A * ADC_MAX) / ADC_VREF_V),
    clampRaw((frame.tempC * ADC_MAX) / ADC_VREF_V / 100),
    clampRaw(LIGHT_RAW_DARK - (frame.lightPct * (LIGHT_RAW_DARK - LIGHT_RAW_BRIGHT)) / 100),
    RAW_DUST,
  ]
  const body = [
    'R',
    1,
    seq,
    frame.flags,
    frame.mask,
    frame.voltageV.toFixed(2),
    frame.currentA.toFixed(3),
    frame.tempC.toFixed(1),
    Math.round(frame.lightPct),
    DUST_PCT,
    ...raw,
    frame.agesMs.join(':'),
  ].join(',')
  return `${body}*${checksum(body)}`
}

export const toLine = (text: string): ReadingLine => {
  const parsed = parseSerialLine(text)
  if (!parsed.ok || parsed.value.kind !== 'reading') {
    throw new Error(`fake board built a bad line: ${text}`)
  }
  return parsed.value
}

const ScenarioSchema = z.enum(SCENARIO_NAMES)

/** `--scenario <name>` or `--scenario=<name>`; `overheat` when absent. */
export const scenarioArg = (argv: readonly string[]): string => {
  const index = argv.findIndex((arg) => arg === '--scenario' || arg.startsWith('--scenario='))
  if (index < 0) return 'overheat'
  const arg = argv[index] ?? ''
  return arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : (argv[index + 1] ?? '')
}

const describeFrame = (frame: Frame): string => {
  const faults = BOARD_FAULT_BITS.filter((_, bit) => (frame.mask & (1 << bit)) !== 0)
  const dark = (frame.flags & DARK) !== 0 ? ' dark' : ''
  const demo = (frame.flags & DEMO) !== 0 ? ' demo' : ''
  return `${faults.length === 0 ? 'normal' : faults.join('+')}${dark}${demo}`
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const main = async (): Promise<void> => {
  const scenario = ScenarioSchema.safeParse(scenarioArg(process.argv.slice(2)))
  if (!scenario.success) {
    console.error(`fake board: unknown scenario. Pick one of: ${SCENARIO_NAMES.join(', ')}`)
    process.exit(1)
  }
  const env = EnvSchema.safeParse(process.env)
  if (!env.success) {
    console.error('fake board: set these in apps/server/.env:')
    console.error(env.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n'))
    process.exit(1)
  }
  const { FAKE_BOARD_URL, DEVICE_KEY } = env.data
  const loop = process.argv.includes('--loop')
  const sessionId = randomBytes(4).toString('hex')
  const frames = scenarioFrames(scenario.data)
  console.log(
    `fake board: ${scenario.data} story (${frames.length} s), session ${sessionId}, posting to ${FAKE_BOARD_URL}`,
  )

  const post = async (seq: number, frame: Frame): Promise<void> => {
    const body = toReadingPost(toLine(readingLine(seq, frame)), sessionId, 0, LIMITS)
    try {
      const res = await fetch(`${FAKE_BOARD_URL}${API_ROUTES.readings}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Device-Key': DEVICE_KEY },
        body: JSON.stringify(body),
      })
      console.log(
        `seq ${seq}  ${frame.tempC.toFixed(1)} °C  ${frame.voltageV.toFixed(2)} V  L${Math.round(frame.lightPct)}%  ${describeFrame(frame)}  -> ${res.status} ${await res.text()}`,
      )
    } catch (error) {
      console.error(`seq ${seq}  post failed: ${error instanceof Error ? error.message : error}`)
    }
  }

  const run = async (startSeq: number): Promise<number> => {
    for (const [second, frame] of frames.entries()) {
      if (shouldPost(frames, second)) await post(startSeq + second + 1, frame)
      else if (frame.silent && !frames[second - 1]?.silent) console.log('board unplugged: no posts')
      await sleep(TICK_MS)
    }
    return startSeq + frames.length
  }

  const lastSeq = await run(0)
  if (!loop) return
  const forever = async (seq: number): Promise<never> => forever(await run(seq))
  await forever(lastSeq)
}

// Run only as a script, never when a test imports it.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main()
}
