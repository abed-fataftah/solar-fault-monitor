// The limits form, as pure functions (spec 0014, AC-10, AC-11, AC-13): the
// starting values, parsing what you type, the − and + steps, validation, and
// the badge beside each board limit. The screen keeps only text and edits.
import {
  BOARD_DEFAULT_LIMITS,
  BOARD_LIMIT_KEYS,
  LIMIT_DECIMALS,
  LIMIT_RANGES,
  OFFLINE_AFTER_S_DEFAULT,
  clearPoint,
  limitStatus,
  onStep,
  type BoardLimitKey,
  type LimitStatus,
  type Limits,
  type LimitsView,
} from '@solar/shared'

/** The four fields, in screen order. */
export const LIMIT_FIELDS = [...BOARD_LIMIT_KEYS, 'offlineAfterS'] as const
export type LimitField = (typeof LIMIT_FIELDS)[number]

export type LimitValues = Readonly<Record<LimitField, number>>
/** What you typed, per field; a field you have not touched is absent. */
export type LimitEdits = Readonly<Partial<Record<LimitField, string>>>

export const FIELD_DECIMALS: Readonly<Record<LimitField, number>> = {
  ...LIMIT_DECIMALS,
  offlineAfterS: 0,
}

export const isBoardKey = (field: LimitField): field is BoardLimitKey => field !== 'offlineAfterS'

/** A value printed with its field's decimals, Western digits: `45.0`, `2.50`, `30`. */
export const formatLimit = (field: LimitField, value: number): string =>
  value.toFixed(FIELD_DECIMALS[field])

/**
 * Where the form starts (spec 0014, AC-10): the limits set from the app, else
 * what the board reports for each key, else the board defaults; offline from
 * the server's value.
 */
export const startValues = (view: LimitsView, board: Limits | null): LimitValues => {
  const boardValue = (key: BoardLimitKey): number =>
    view.set?.[key] ?? board?.[key] ?? BOARD_DEFAULT_LIMITS[key]
  return {
    ot: boardValue('ot'),
    lo: boardValue('lo'),
    sh: boardValue('sh'),
    offlineAfterS: view.offlineAfterS,
  }
}

export const DEFAULT_VALUES: LimitValues = {
  ...BOARD_DEFAULT_LIMITS,
  offlineAfterS: OFFLINE_AFTER_S_DEFAULT,
}

// An Arabic keyboard types ٠ to ٩ (and ۰ to ۹ in Persian layouts) and ٫ for the decimal point.
const toWesternDigits = (text: string): string =>
  text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, '.')

/** The number you typed, or null when it isn't one. */
export const parseLimit = (text: string): number | null => {
  const clean = toWesternDigits(text.trim())
  if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(clean)) return null
  const value = Number(clean)
  return Number.isFinite(value) ? value : null
}

export type FieldError =
  | { readonly kind: 'required' }
  | { readonly kind: 'notNumber' }
  | { readonly kind: 'range'; readonly min: number; readonly max: number }
  | { readonly kind: 'step'; readonly step: number }
  | { readonly kind: 'server' }

/** The same rules as `LimitsPutSchema`, so the server's 422 is only a backstop. */
export const validateLimit = (field: LimitField, text: string): FieldError | null => {
  if (text.trim() === '') return { kind: 'required' }
  const value = parseLimit(text)
  if (value === null) return { kind: 'notNumber' }
  const { min, max, step } = LIMIT_RANGES[field]
  if (value < min || value > max) return { kind: 'range', min, max }
  if (!onStep(value, step)) return { kind: 'step', step }
  return null
}

const roundField = (field: LimitField, value: number): number => {
  const factor = 10 ** FIELD_DECIMALS[field]
  return Math.round(value * factor) / factor
}

/**
 * One − or + press: the next whole step in that direction, kept inside the
 * range. A value off its step snaps to the nearest step on that side first.
 */
export const stepLimit = (field: LimitField, value: number, direction: -1 | 1): number => {
  const { min, max, step } = LIMIT_RANGES[field]
  const steps = value / step
  const onGrid = Math.abs(steps - Math.round(steps)) < 1e-6
  const next = onGrid
    ? Math.round(steps) + direction
    : direction === 1
      ? Math.ceil(steps)
      : Math.floor(steps)
  return roundField(field, Math.min(max, Math.max(min, next * step)))
}

/** Can − (or +) still move this value? Not past the range ends, and not when the text isn't a number. */
export const canStep = (field: LimitField, text: string, direction: -1 | 1): boolean => {
  const value = parseLimit(text)
  if (value === null) return false
  const { min, max } = LIMIT_RANGES[field]
  return direction === 1 ? value < max : value > min
}

/** The text a field shows: your edit, else its starting value. */
export const fieldText = (field: LimitField, edits: LimitEdits, start: LimitValues): string =>
  edits[field] ?? formatLimit(field, start[field])

/** True when any field you edited no longer equals its starting value. */
export const isDirty = (edits: LimitEdits, start: LimitValues): boolean =>
  LIMIT_FIELDS.some((field) => {
    const text = edits[field]
    if (text === undefined) return false
    const value = parseLimit(text)
    return value === null || roundField(field, value) !== roundField(field, start[field])
  })

export type FormCheck =
  | { readonly ok: true; readonly values: LimitValues }
  | { readonly ok: false; readonly errors: Readonly<Partial<Record<LimitField, FieldError>>> }

/** Every field checked; on success the values to send, rounded to their decimals. */
export const checkForm = (edits: LimitEdits, start: LimitValues): FormCheck => {
  const errors = Object.fromEntries(
    LIMIT_FIELDS.flatMap((field) => {
      const error = validateLimit(field, fieldText(field, edits, start))
      return error === null ? [] : [[field, error]]
    }),
  ) as Partial<Record<LimitField, FieldError>>
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  const value = (field: LimitField) =>
    roundField(field, parseLimit(fieldText(field, edits, start)) ?? start[field])
  return {
    ok: true,
    values: {
      ot: value('ot'),
      lo: value('lo'),
      sh: value('sh'),
      offlineAfterS: value('offlineAfterS'),
    },
  }
}

/** The edits that turn the form into the board defaults (spec 0014, AC-10). */
export const defaultEdits = (): LimitEdits =>
  Object.fromEntries(
    LIMIT_FIELDS.map((field) => [field, formatLimit(field, DEFAULT_VALUES[field])]),
  )

/** Where the fault the field opens clears, printed with the field's decimals ("46.0", "3.00", "35"). */
export const clearText = (key: BoardLimitKey, text: string): string | null => {
  const value = parseLimit(text)
  if (value === null || validateLimit(key, text) !== null) return null
  return formatLimit(key, clearPoint(key, value))
}

/** The fields named in a 422's issues (`path[0]`), so each shows its error. */
export const fieldsFromIssues = (
  issues: readonly { readonly path: readonly (string | number)[] }[],
): readonly LimitField[] =>
  LIMIT_FIELDS.filter((field) => issues.some((issue) => issue.path[0] === field))

/** The later of two moments, either of which may be unknown. */
const later = (a: Date | null, b: Date | null): Date | null =>
  a === null ? b : b === null ? a : a > b ? a : b

export type BoardInput = {
  readonly online: boolean
  readonly limits: Limits | null
}

/**
 * The badge per board limit (spec 0014, AC-11). The 2 minute clock starts at
 * the later of the save and the moment the app last saw the board come online.
 */
export const limitBadges = (
  view: LimitsView,
  board: BoardInput,
  onlineSince: Date | null,
  now: Date,
): Readonly<Record<BoardLimitKey, LimitStatus>> => {
  const updatedAt = view.updatedAt === null ? null : new Date(view.updatedAt)
  const since = later(updatedAt, onlineSince)
  const status = (key: BoardLimitKey) =>
    limitStatus({
      key,
      set: view.set?.[key] ?? null,
      reported: board.limits?.[key],
      online: board.online,
      since,
      now,
    })
  return { ot: status('ot'), lo: status('lo'), sh: status('sh') }
}
