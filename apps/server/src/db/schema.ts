// Database schema, spec 0002 ("Data model"). Every invariant the database can
// hold is a constraint here, not only an app check.
import {
  EVAL_RUN_KINDS,
  FAULT_TYPES,
  LOCALES,
  PUSH_EVENTS,
  PUSH_PLATFORMS,
  QUIET_SCENARIOS,
  type Limits,
} from '@solar/shared'
import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

/** Every time column: UTC, set from the server's one Node clock (never `now()`), except `created_at`. */
const utc = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

const rawCount = (name: string) => smallint(name).notNull()

export const faultType = pgEnum('fault_type', FAULT_TYPES)
export const locale = pgEnum('locale', LOCALES)
export const pushPlatform = pgEnum('push_platform', PUSH_PLATFORMS)
export const pushEvent = pgEnum('push_event', PUSH_EVENTS)
export const evalRunKind = pgEnum('eval_run_kind', EVAL_RUN_KINDS)
export const evalQuietScenario = pgEnum('eval_quiet_scenario', QUIET_SCENARIOS)

export const readings = pgTable(
  'readings',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    receivedAt: utc('received_at').notNull(),
    sessionId: text('session_id').notNull(),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    voltageV: real('voltage_v').notNull(),
    currentA: real('current_a').notNull(),
    tempC: real('temp_c').notNull(),
    lightPct: real('light_pct').notNull(),
    dustPct: real('dust_pct').notNull(),
    rawVoltage: rawCount('raw_voltage'),
    rawCurrent: rawCount('raw_current'),
    rawTemp: rawCount('raw_temp'),
    rawLight: rawCount('raw_light'),
    rawDust: rawCount('raw_dust'),
    faultMask: smallint('fault_mask').notNull(),
    dark: boolean('dark').notNull(),
    demo: boolean('demo').notNull(),
  },
  (t) => [
    unique('readings_session_seq_unique').on(t.sessionId, t.seq),
    index('readings_received_at_idx').on(t.receivedAt.desc()),
    check(
      'readings_raw_counts_check',
      sql`${t.rawVoltage} between 0 and 1023 and ${t.rawCurrent} between 0 and 1023 and ${t.rawTemp} between 0 and 1023 and ${t.rawLight} between 0 and 1023 and ${t.rawDust} between 0 and 1023`,
    ),
    check('readings_fault_mask_check', sql`${t.faultMask} between 0 and 15`),
  ],
)

export const faults = pgTable(
  'faults',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    type: faultType('type').notNull(),
    demo: boolean('demo').notNull(),
    triggerValue: real('trigger_value').notNull(),
    limitValue: real('limit_value'),
    worstValue: real('worst_value').notNull(),
    detectedAt: utc('detected_at').notNull(),
    openedAt: utc('opened_at').notNull(),
    pushSentAt: utc('push_sent_at'),
    clearedAt: utc('cleared_at'),
    openReadingId: bigint('open_reading_id', { mode: 'number' }).references(() => readings.id, {
      onDelete: 'restrict',
    }),
    clearReadingId: bigint('clear_reading_id', { mode: 'number' }).references(() => readings.id, {
      onDelete: 'restrict',
    }),
  },
  (t) => [
    // At most one open fault per type.
    uniqueIndex('faults_one_open_per_type')
      .on(t.type)
      .where(sql`${t.clearedAt} is null`),
    index('faults_opened_at_idx').on(t.openedAt.desc()),
    check('faults_cleared_after_opened', sql`${t.clearedAt} >= ${t.openedAt}`),
  ],
)

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  locale: locale('locale').notNull(),
  /** From the subscribe request's User-Agent, never the User-Agent itself (spec 0012, AC-9). */
  platform: pushPlatform('platform').notNull().default('other'),
  createdAt: utc('created_at').notNull().defaultNow(),
  lastSeenAt: utc('last_seen_at').notNull().defaultNow(),
})

export const boardState = pgTable(
  'board_state',
  {
    id: smallint('id').primaryKey().default(1),
    lastSeenAt: utc('last_seen_at'),
    lastDemo: boolean('last_demo').notNull().default(false),
    /** Known limit keys only. */
    limits: jsonb('limits').$type<Limits>(),
    limitsUpdatedAt: utc('limits_updated_at'),
  },
  (t) => [check('board_state_single_row', sql`${t.id} = 1`)],
)

export const settings = pgTable(
  'settings',
  {
    id: smallint('id').primaryKey().default(1),
    offlineAfterS: integer('offline_after_s').notNull().default(30),
    retentionDays: integer('retention_days').notNull().default(30),
    // Limits set from the app (spec 0014). All null until the first save: the
    // board's own limits rule. `board_state.limits` stays the proof of what the
    // board really uses.
    overheatC: real('overheat_c'),
    lowOutputW: real('low_output_w'),
    shadingPct: real('shading_pct'),
    /** Set by the database's `now()` on every save (spec 0014, AC-4). */
    updatedAt: utc('updated_at'),
  },
  (t) => [
    check('settings_single_row', sql`${t.id} = 1`),
    check('settings_offline_after_s_range', sql`${t.offlineAfterS} between 10 and 600`),
    check('settings_retention_days_range', sql`${t.retentionDays} between 1 and 365`),
    // Kept equal to LIMIT_RANGES in packages/shared (spec 0014, AC-1).
    check('settings_overheat_c_range', sql`${t.overheatC} between 30 and 80`),
    check('settings_low_output_w_range', sql`${t.lowOutputW} between 0.5 and 20`),
    check('settings_shading_pct_range', sql`${t.shadingPct} between 15 and 54`),
    check(
      'settings_board_limits_together',
      sql`num_nonnulls(${t.overheatC}, ${t.lowOutputW}, ${t.shadingPct}) in (0, 3)`,
    ),
  ],
)

// ---- Fault detection evaluation (spec 0012). Raw facts only; outcomes are
// computed on read by eval/score.ts and never stored.

export const pushSends = pgTable(
  'push_sends',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    faultId: bigint('fault_id', { mode: 'number' })
      .notNull()
      .references(() => faults.id, { onDelete: 'restrict' }),
    subscriptionId: bigint('subscription_id', { mode: 'number' }).references(
      () => pushSubscriptions.id,
      { onDelete: 'set null' },
    ),
    platform: pushPlatform('platform').notNull(),
    event: pushEvent('event').notNull(),
    attempt: smallint('attempt').notNull(),
    /** When the push service answered (or the send failed). */
    sentAt: utc('sent_at').notNull(),
    /** Null on a network error. */
    statusCode: smallint('status_code'),
    accepted: boolean('accepted').notNull(),
  },
  (t) => [
    index('push_sends_fault_id_idx').on(t.faultId),
    check('push_sends_attempt_check', sql`${t.attempt} in (1, 2)`),
  ],
)

export const pushReceipts = pgTable(
  'push_receipts',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    faultId: bigint('fault_id', { mode: 'number' })
      .notNull()
      .references(() => faults.id, { onDelete: 'restrict' }),
    subscriptionId: bigint('subscription_id', { mode: 'number' }).references(
      () => pushSubscriptions.id,
      { onDelete: 'set null' },
    ),
    event: pushEvent('event').notNull(),
    platform: pushPlatform('platform').notNull(),
    receivedAt: utc('received_at').notNull(),
  },
  (t) => [
    unique('push_receipts_once').on(t.faultId, t.subscriptionId, t.event),
    index('push_receipts_received_at_idx').on(t.receivedAt),
  ],
)

export const evalSessions = pgTable(
  'eval_sessions',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    label: text('label').notNull(),
    note: text('note'),
    startedAt: utc('started_at').notNull(),
    endedAt: utc('ended_at'),
    limits: jsonb('limits').$type<Limits>(),
    offlineAfterS: integer('offline_after_s').notNull(),
    excluded: boolean('excluded').notNull().default(false),
    excludeReason: text('exclude_reason'),
  },
  (t) => [
    uniqueIndex('eval_sessions_one_open')
      .on(sql`(true)`)
      .where(sql`${t.endedAt} is null`),
    check('eval_sessions_label_length', sql`char_length(${t.label}) between 1 and 80`),
    check('eval_sessions_ended_after_started', sql`${t.endedAt} >= ${t.startedAt}`),
    check('eval_sessions_exclude_reason', sql`${t.excluded} = (${t.excludeReason} is not null)`),
  ],
)

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    sessionId: bigint('session_id', { mode: 'number' })
      .notNull()
      .references(() => evalSessions.id, { onDelete: 'restrict' }),
    kind: evalRunKind('kind').notNull(),
    expectedType: faultType('expected_type'),
    demo: boolean('demo'),
    method: text('method'),
    chainFrom: bigint('chain_from', { mode: 'number' }).references((): AnyPgColumn => evalRuns.id, {
      onDelete: 'restrict',
    }),
    quietScenario: evalQuietScenario('quiet_scenario'),
    windowS: integer('window_s'),
    clearWindowS: integer('clear_window_s'),
    startedAt: utc('started_at').notNull(),
    restoredAt: utc('restored_at'),
    endedAt: utc('ended_at'),
    aborted: boolean('aborted').notNull().default(false),
    invalid: boolean('invalid').notNull().default(false),
    invalidReason: text('invalid_reason'),
    note: text('note'),
  },
  (t) => [
    index('eval_runs_session_id_idx').on(t.sessionId),
    uniqueIndex('eval_runs_one_open')
      .on(sql`(true)`)
      .where(sql`${t.endedAt} is null`),
    check(
      'eval_runs_kind_fields',
      sql`(${t.kind} = 'trial' and ${t.expectedType} is not null and ${t.demo} is not null and ${t.method} is not null and ${t.windowS} is not null and ${t.clearWindowS} is not null and ${t.quietScenario} is null)
        or (${t.kind} = 'quiet' and ${t.quietScenario} is not null and ${t.expectedType} is null and ${t.demo} is null and ${t.method} is null and ${t.chainFrom} is null and ${t.windowS} is null and ${t.clearWindowS} is null and ${t.restoredAt} is null)`,
    ),
    check('eval_runs_chain_only_demo', sql`${t.chainFrom} is null or ${t.demo}`),
    check('eval_runs_offline_not_demo', sql`${t.expectedType} <> 'offline' or not ${t.demo}`),
    check(
      'eval_runs_method_length',
      sql`${t.method} is null or char_length(${t.method}) between 1 and 80`,
    ),
    check('eval_runs_windows_positive', sql`${t.windowS} > 0 and ${t.clearWindowS} > 0`),
    check('eval_runs_restored_after_started', sql`${t.restoredAt} >= ${t.startedAt}`),
    check('eval_runs_ended_after_started', sql`${t.endedAt} >= ${t.startedAt}`),
    check('eval_runs_invalid_reason', sql`${t.invalid} = (${t.invalidReason} is not null)`),
    check('eval_runs_invalid_only_ended', sql`not ${t.invalid} or ${t.endedAt} is not null`),
  ],
)

export type ReadingRow = typeof readings.$inferSelect
export type NewReadingRow = typeof readings.$inferInsert
export type FaultRow = typeof faults.$inferSelect
export type NewFaultRow = typeof faults.$inferInsert
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect
export type BoardStateRow = typeof boardState.$inferSelect
export type SettingsRow = typeof settings.$inferSelect
export type PushSendRow = typeof pushSends.$inferSelect
export type NewPushSendRow = typeof pushSends.$inferInsert
export type PushReceiptRow = typeof pushReceipts.$inferSelect
export type EvalSessionRow = typeof evalSessions.$inferSelect
export type EvalRunRow = typeof evalRuns.$inferSelect
export type NewEvalRunRow = typeof evalRuns.$inferInsert
