// Database schema, spec 0002 ("Data model"). Every invariant the database can
// hold is a constraint here, not only an app check.
import { FAULT_TYPES, LOCALES, type Limits } from '@solar/shared'
import { sql } from 'drizzle-orm'
import {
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
  },
  (t) => [
    check('settings_single_row', sql`${t.id} = 1`),
    check('settings_offline_after_s_range', sql`${t.offlineAfterS} between 10 and 600`),
    check('settings_retention_days_range', sql`${t.retentionDays} between 1 and 365`),
  ],
)

export type ReadingRow = typeof readings.$inferSelect
export type NewReadingRow = typeof readings.$inferInsert
export type FaultRow = typeof faults.$inferSelect
export type NewFaultRow = typeof faults.$inferInsert
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect
export type BoardStateRow = typeof boardState.$inferSelect
export type SettingsRow = typeof settings.$inferSelect
