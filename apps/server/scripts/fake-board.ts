// Fake board (spec 0005, AC-15): plays a scripted overheat against the server
// the way the Uno and ESP32 would, so you can work on the server, the app and
// push with no hardware on the desk.
//
//   corepack pnpm fake-board            one run of the timeline
//   corepack pnpm fake-board --loop     repeat it until you stop it
//
// Reads FAKE_BOARD_URL (default http://localhost:8787) and DEVICE_KEY from
// apps/server/.env. Every body is built from a real `R` line through the
// shared parseSerialLine and toReadingPost, the same contract as the ESP32.
import { randomBytes } from 'node:crypto'
import {
  API_ROUTES,
  checksum,
  parseSerialLine,
  toReadingPost,
  type Limits,
  type ReadingLine,
} from '@solar/shared'
import { z } from 'zod'

const EnvSchema = z.object({
  FAKE_BOARD_URL: z.url().default('http://localhost:8787'),
  DEVICE_KEY: z.string().min(32, 'DEVICE_KEY must be at least 32 characters'),
})

/** Same numbers as firmware/uno/include/limits.h. */
const OVERHEAT_C = 50
const OVERHEAT_CLEAR_GAP_C = 4
const FAULT_CONFIRM_READINGS = 3
const FAULT_MIN_OPEN_MS = 10_000
const LIMITS: Limits = { ot: OVERHEAT_C, pc: 1, lo: 2.5, sh: 30, dk: 10 }

const POST_EVERY_S = 5
const TICK_MS = 1000

/** `from` to `to` inclusive, by `step` (negative counts down). */
const range = (from: number, to: number, step: number): readonly number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step)

/** One temperature per second: normal, warming, holding, cooling, normal. */
export const timeline = (): readonly number[] => {
  return [
    ...Array<number>(15).fill(31),
    ...range(32, 58, 1),
    ...Array<number>(20).fill(58),
    ...range(57, 44, -1),
    ...Array<number>(10).fill(31),
  ]
}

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

/** An `R` line exactly as the Uno prints it, checksum included. */
export const readingLine = (seq: number, tempC: number, ageMs: number | null): string => {
  const rawTemp = Math.min(1023, Math.max(0, Math.round((tempC * 1024) / 500)))
  const mask = ageMs === null ? 0 : 1
  const ages = ageMs === null ? '' : String(ageMs)
  const body = `R,1,${seq},0,${mask},12.41,0.832,${tempC.toFixed(1)},78,12,512,300,${rawTemp},800,120,${ages}`
  return `${body}*${checksum(body)}`
}

const toLine = (text: string): ReadingLine => {
  const parsed = parseSerialLine(text)
  if (!parsed.ok || parsed.value.kind !== 'reading') {
    throw new Error(`fake board built a bad line: ${text}`)
  }
  return parsed.value
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const main = async (): Promise<void> => {
  const env = EnvSchema.safeParse(process.env)
  if (!env.success) {
    console.error('fake board: set these in apps/server/.env:')
    console.error(env.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n'))
    process.exit(1)
  }
  const { FAKE_BOARD_URL, DEVICE_KEY } = env.data
  const loop = process.argv.includes('--loop')
  const sessionId = randomBytes(4).toString('hex')
  const temps = timeline()
  console.log(`fake board: session ${sessionId}, posting to ${FAKE_BOARD_URL}`)

  const post = async (seq: number, tempC: number, ageMs: number | null): Promise<void> => {
    const body = toReadingPost(toLine(readingLine(seq, tempC, ageMs)), sessionId, 0, LIMITS)
    try {
      const res = await fetch(`${FAKE_BOARD_URL}${API_ROUTES.readings}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Device-Key': DEVICE_KEY },
        body: JSON.stringify(body),
      })
      const fault = ageMs === null ? 'normal' : `OVERHEAT age ${ageMs} ms`
      console.log(
        `seq ${seq}  ${tempC.toFixed(1)} °C  ${fault}  -> ${res.status} ${await res.text()}`,
      )
    } catch (error) {
      console.error(`seq ${seq}  post failed: ${error instanceof Error ? error.message : error}`)
    }
  }

  const run = async (startSeq: number): Promise<number> => {
    const state = { tracker: TRACKER_START, previousMask: 0, seq: startSeq }
    for (const [second, tempC] of temps.entries()) {
      const nowMs = second * TICK_MS
      const { next, ageMs } = stepOverheat(state.tracker, tempC, nowMs)
      const mask = ageMs === null ? 0 : 1
      state.tracker = next
      state.seq += 1
      // Like the ESP32: every 5 s, and right away when the fault mask changes.
      if (second % POST_EVERY_S === 0 || mask !== state.previousMask) {
        await post(state.seq, tempC, ageMs)
      }
      state.previousMask = mask
      await sleep(TICK_MS)
    }
    return state.seq
  }

  const lastSeq = await run(0)
  if (!loop) return
  const forever = async (seq: number): Promise<never> => forever(await run(seq))
  await forever(lastSeq)
}

void main()
