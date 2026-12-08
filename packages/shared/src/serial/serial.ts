// Reference parser for the Uno to ESP32 serial line (spec 0002, "Serial line").
// The ESP32 parser (feature 5) follows the same rules; the golden fixtures in
// ./fixtures.ts are the shared test cases for both.
import { LIMIT_KEYS, PROTOCOL_VERSION, type LimitKey } from '../faults/faults'
import { LIMIT_DECIMALS, type BoardLimits } from '../limits/limits'
import type { Limits, ReadingPost } from '../readings/readings'
import { err, ok, type Result } from '../result'

export const MAX_LINE_LENGTH = 160
export const READING_FIELD_COUNT = 16

export type ReadingLine = {
  readonly kind: 'reading'
  readonly seq: number
  readonly flags: number
  readonly faultMask: number
  readonly voltageV: number
  readonly currentA: number
  readonly tempC: number
  readonly lightPct: number
  readonly dustPct: number
  readonly raw: ReadingPost['raw']
  /** As the Uno sent them, before the ESP32 adds its hold time. */
  readonly faultAgesMs: readonly number[]
}

export type ConfigLine = {
  readonly kind: 'config'
  /** Known keys only; unknown keys are ignored. */
  readonly limits: Limits
}

export type SerialLine = ReadingLine | ConfigLine

export type SerialErrorKind =
  | 'too_long'
  | 'malformed'
  | 'bad_checksum'
  | 'unknown_type'
  | 'bad_version'
  | 'field_count'
  | 'not_numeric'

export type SerialError = { readonly kind: SerialErrorKind; readonly detail: string }

const fail = (kind: SerialErrorKind, detail: string) => err<SerialError>({ kind, detail })

const UINT = /^\d+$/
const DECIMAL = /^-?\d+(\.\d+)?$/
const CHECKSUM = /^[0-9A-F]{2}$/

/** XOR of every byte from the line start up to (not including) `*`, as 2 uppercase hex digits. */
export const checksum = (body: string): string =>
  [...body]
    .reduce((acc, ch) => acc ^ ch.charCodeAt(0), 0)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0')

const stripLineEnd = (line: string): string => line.replace(/\r?\n$/, '').replace(/\r$/, '')

const isKnownLimitKey = (key: string): key is LimitKey =>
  (LIMIT_KEYS as readonly string[]).includes(key)

const parseReading = (fields: readonly string[]): Result<ReadingLine, SerialError> => {
  if (fields.length !== READING_FIELD_COUNT) {
    return fail('field_count', `expected ${READING_FIELD_COUNT} fields, got ${fields.length}`)
  }
  const [, , seq, flags, mask, v, a, t, l, d, rv, ra, rt, rl, rd, ages] =
    fields as readonly string[]
  const uints = { seq, flags, mask, rv, ra, rt, rl, rd, l, d }
  const decimals = { v, a, t }
  const badUint = Object.entries(uints).find(([, text]) => !UINT.test(text ?? ''))
  if (badUint) return fail('not_numeric', `field ${badUint[0]} = "${badUint[1]}"`)
  const badDecimal = Object.entries(decimals).find(([, text]) => !DECIMAL.test(text ?? ''))
  if (badDecimal) return fail('not_numeric', `field ${badDecimal[0]} = "${badDecimal[1]}"`)
  const ageTexts = ages === '' || ages === undefined ? [] : ages.split(':')
  const badAge = ageTexts.find((text) => !UINT.test(text))
  if (badAge !== undefined) return fail('not_numeric', `age "${badAge}"`)

  return ok({
    kind: 'reading',
    seq: Number(seq),
    flags: Number(flags),
    faultMask: Number(mask),
    voltageV: Number(v),
    currentA: Number(a),
    tempC: Number(t),
    lightPct: Number(l),
    dustPct: Number(d),
    raw: {
      voltage: Number(rv),
      current: Number(ra),
      temp: Number(rt),
      light: Number(rl),
      dust: Number(rd),
    },
    faultAgesMs: ageTexts.map(Number),
  })
}

const parseConfig = (fields: readonly string[]): Result<ConfigLine, SerialError> => {
  const pairs = fields.slice(2).map((pair) => {
    const at = pair.indexOf('=')
    return at < 1 ? null : ([pair.slice(0, at), pair.slice(at + 1)] as const)
  })
  const badPairIndex = pairs.indexOf(null)
  if (badPairIndex >= 0) return fail('malformed', `pair "${fields[badPairIndex + 2]}" has no key`)
  const known = pairs.filter(
    (pair): pair is readonly [LimitKey, string] => pair !== null && isKnownLimitKey(pair[0]),
  )
  const badValue = known.find(([, value]) => !DECIMAL.test(value))
  if (badValue) return fail('not_numeric', `${badValue[0]} = "${badValue[1]}"`)
  return ok({
    kind: 'config',
    limits: Object.fromEntries(known.map(([key, value]) => [key, Number(value)])),
  })
}

/** Parses one serial line. Never throws: every rejection is a typed error. */
export const parseSerialLine = (input: string): Result<SerialLine, SerialError> => {
  const line = stripLineEnd(input)
  if (line.length > MAX_LINE_LENGTH) {
    return fail('too_long', `${line.length} > ${MAX_LINE_LENGTH} characters`)
  }
  const star = line.lastIndexOf('*')
  if (star < 0) return fail('malformed', 'no "*" before the checksum')
  const body = line.slice(0, star)
  const sent = line.slice(star + 1)
  if (!CHECKSUM.test(sent)) return fail('malformed', `checksum "${sent}" is not 2 hex digits`)
  const computed = checksum(body)
  if (computed !== sent) return fail('bad_checksum', `sent ${sent}, computed ${computed}`)

  const fields = body.split(',')
  const [type, version] = fields
  if (type !== 'R' && type !== 'C') return fail('unknown_type', `type "${type ?? ''}"`)
  if (version !== String(PROTOCOL_VERSION)) return fail('bad_version', `version "${version ?? ''}"`)
  return type === 'R' ? parseReading(fields) : parseConfig(fields)
}

/**
 * Builds the POST body the way the ESP32 does: copies the fields across,
 * adds the time it held the line to every age, and includes the latest
 * config limits only once a config line has arrived.
 */
export const toReadingPost = (
  line: ReadingLine,
  sessionId: string,
  holdMs: number,
  limits?: Limits,
): ReadingPost => ({
  v: PROTOCOL_VERSION,
  sessionId,
  seq: line.seq,
  flags: line.flags,
  faultMask: line.faultMask,
  faultAgesMs: line.faultAgesMs.map((age) => age + holdMs),
  voltageV: line.voltageV,
  currentA: line.currentA,
  tempC: line.tempC,
  lightPct: line.lightPct,
  dustPct: line.dustPct,
  raw: line.raw,
  ...(limits === undefined ? {} : { limits }),
})

/**
 * The `L` line the ESP32 writes to the Uno (spec 0014, AC-6), without `\n`:
 * `L,1,ot=<1 dp>,lo=<2 dp>,sh=<0 dp>*<XX>`. The TypeScript reference for the
 * ESP32 builder; `GOLDEN_LIMITS_LINE` pins its exact text.
 */
export const buildLimitsLine = (limits: BoardLimits): string => {
  const body =
    `L,${PROTOCOL_VERSION}` +
    `,ot=${limits.ot.toFixed(LIMIT_DECIMALS.ot)}` +
    `,lo=${limits.lo.toFixed(LIMIT_DECIMALS.lo)}` +
    `,sh=${limits.sh.toFixed(LIMIT_DECIMALS.sh)}`
  return `${body}*${checksum(body)}`
}
