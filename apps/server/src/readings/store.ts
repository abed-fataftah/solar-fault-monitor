// The database edge for this slice (spec 0005, "Server request flow"). The
// `Store` type is what routes and the push dispatcher see; `createDbStore` is
// the Drizzle implementation, and route tests pass an in memory one.
import {
  BOARD_FAULT_BITS,
  decodeFlags,
  type BoardFaultType,
  type BoardStatus,
  type FaultDetail,
  type FaultDto,
  type FaultPage,
  type FaultsQuery,
  type LiveSnapshot,
  type PushPlatform,
  type PushSubscribeBody,
  type ChartRange,
  type ReadingSeries,
  type ReadingDto,
  type ReadingPost,
  type LimitsPut,
  roundBoardLimits,
} from '@solar/shared'
import { and, desc, eq, gte, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm'
import type { Db } from '../db/client.ts'
import {
  boardState,
  faults,
  pushSends,
  pushSubscriptions,
  readings,
  settings,
  type NewPushSendRow,
} from '../db/schema.ts'
import { seriesBucketsQuery, seriesFaultsQuery } from '../charts/series-query.ts'
import { seriesWindow, toReadingSeries, type BucketRow } from '../charts/series.ts'
import { toFaultPage } from '../faults/page.ts'
import { settingsFromRow, type Settings } from '../limits/settings-state.ts'
import { toBoardStatus } from '../live/board.ts'
import { planOffline } from '../offline/offline.ts'
import type { PushEvent, Subscription } from '../push/types.ts'
import { toFaultDto, toReadingDto } from './dto.ts'
import { planTransitions } from './transitions.ts'

export const SUBSCRIPTION_CAP = 50

export type IngestResult = {
  readonly duplicate: boolean
  /** One `started` per opened fault and one `cleared` per cleared fault (`offline` included). */
  readonly events: readonly PushEvent[]
  /** The stored reading for the stream; null for a duplicate. */
  readonly reading: ReadingDto | null
  /** The board after this reading, for the stream. */
  readonly board: BoardStatus
}

export type OfflineTick = {
  readonly now: Date
  readonly bootAt: Date
  readonly offlineAfterS: number
}

export type OfflineOpened = { readonly fault: FaultDto; readonly board: BoardStatus }

export type Store = {
  readonly ingestReading: (input: {
    readonly post: ReadingPost
    readonly receivedAt: Date
  }) => Promise<IngestResult>
  readonly faultDetail: (id: number) => Promise<FaultDetail | null>
  /** `GET /api/faults`: newest first by id, ids below `cursor`, filtered by `demo` when set. */
  readonly listFaults: (query: FaultsQuery) => Promise<FaultPage>
  /** Upserts on `endpoint`; `platform` is updated on every resubscribe (spec 0012, AC-9). */
  readonly upsertSubscription: (
    body: PushSubscribeBody,
    now: Date,
    platform: PushPlatform,
  ) => Promise<void>
  readonly deleteSubscription: (endpoint: string) => Promise<void>
  readonly listSubscriptions: () => Promise<readonly Subscription[]>
  /** Sets `push_sent_at` only while it is null. */
  readonly markPushSent: (faultId: number, at: Date) => Promise<void>
  /** One `push_sends` row per send attempt (spec 0012, AC-9). */
  readonly recordPushSend: (row: NewPushSendRow) => Promise<void>
  readonly isFaultCleared: (faultId: number) => Promise<boolean>
  /** Open faults opened at or after `since` with a null `push_sent_at` (boot push, AC-8). */
  readonly faultsAwaitingPush: (since: Date) => Promise<readonly FaultDto[]>
  /** `GET /api/readings/series` (spec 0013): bucketed readings and the faults in the window. */
  readonly readingSeries: (range: ChartRange, now: Date) => Promise<ReadingSeries>
  /** `GET /api/readings/latest`: board, latest reading and open faults. */
  readonly snapshot: () => Promise<LiveSnapshot>
  /** The settings the app can change, read once at boot into `settings-state.ts` (spec 0014). */
  readonly loadSettings: () => Promise<Settings>
  /** One `update settings` with all four values and `updated_at = now()`; returns the stored row. */
  readonly saveSettings: (values: LimitsPut) => Promise<Settings>
  /** One offline timer tick under the board lock: opens `offline` if the board went silent. */
  readonly tickOffline: (tick: OfflineTick) => Promise<OfflineOpened | null>
}

const withCode = (value: unknown): string | undefined =>
  typeof value === 'object' && value !== null && 'code' in value && typeof value.code === 'string'
    ? value.code
    : undefined

/** The Postgres error code of a failed query, through Drizzle's wrapper. */
export const pgErrorCode = (error: unknown): string | undefined => {
  const cause = typeof error === 'object' && error !== null && 'cause' in error ? error.cause : null
  return withCode(error) ?? withCode(cause)
}

const UNIQUE_VIOLATION = '23505'

const isBoardType = (type: string): type is BoardFaultType =>
  (BOARD_FAULT_BITS as readonly string[]).includes(type)

export const createDbStore = (db: Db): Store => {
  const ingestOnce = (post: ReadingPost, receivedAt: Date): Promise<IngestResult> =>
    db.transaction(async (tx) => {
      // Row 1 is seeded by migration 0000. The lock serializes every reading.
      await tx
        .select({ id: boardState.id })
        .from(boardState)
        .where(eq(boardState.id, 1))
        .for('update')

      const { dark, demo } = decodeFlags(post.flags)
      const [offlineRow] = await tx
        .select({ id: faults.id })
        .from(faults)
        .where(and(eq(faults.type, 'offline'), isNull(faults.clearedAt)))
      const [inserted] = await tx
        .insert(readings)
        .values({
          receivedAt,
          sessionId: post.sessionId,
          seq: post.seq,
          voltageV: post.voltageV,
          currentA: post.currentA,
          tempC: post.tempC,
          lightPct: post.lightPct,
          dustPct: post.dustPct,
          rawVoltage: post.raw.voltage,
          rawCurrent: post.raw.current,
          rawTemp: post.raw.temp,
          rawLight: post.raw.light,
          rawDust: post.raw.dust,
          faultMask: post.faultMask,
          dark,
          demo,
        })
        .onConflictDoNothing({ target: [readings.sessionId, readings.seq] })
        .returning()

      const [state] = await tx
        .update(boardState)
        .set({
          lastSeenAt: receivedAt,
          lastDemo: demo,
          ...(post.limits === undefined
            ? {}
            : { limits: post.limits, limitsUpdatedAt: receivedAt }),
        })
        .where(eq(boardState.id, 1))
        .returning({ limits: boardState.limits })

      const limits = state?.limits ?? null
      const boardAfter = (offlineOpen: boolean): BoardStatus =>
        toBoardStatus({ lastSeenAt: receivedAt, dark, demo, limits, offlineOpen })

      // A duplicate is not stored, so it never clears `offline` (spec 0002).
      if (inserted === undefined) {
        return {
          duplicate: true,
          events: [],
          reading: null,
          board: boardAfter(offlineRow !== undefined),
        }
      }

      const openRows = await tx
        .select({ id: faults.id, type: faults.type, worstValue: faults.worstValue })
        .from(faults)
        .where(and(isNull(faults.clearedAt), inArray(faults.type, [...BOARD_FAULT_BITS])))

      const plan = planTransitions({
        openFaults: openRows.flatMap((row) =>
          isBoardType(row.type) ? [{ id: row.id, type: row.type, worstValue: row.worstValue }] : [],
        ),
        post,
        readingId: inserted.id,
        receivedAt,
        limits,
      })
      // The next stored reading clears `offline` (spec 0002, State transitions).
      const clearIds = [
        ...plan.clear.map(({ id }) => id),
        ...(offlineRow === undefined ? [] : [offlineRow.id]),
      ]

      const opened =
        plan.open.length === 0
          ? []
          : await tx
              .insert(faults)
              .values(plan.open.map((fault) => ({ ...fault })))
              .returning()
      for (const { id, worstValue } of plan.worse) {
        await tx.update(faults).set({ worstValue }).where(eq(faults.id, id))
      }
      const cleared =
        clearIds.length === 0
          ? []
          : await tx
              .update(faults)
              .set({ clearedAt: receivedAt, clearReadingId: inserted.id })
              .where(inArray(faults.id, clearIds))
              .returning()

      return {
        duplicate: false,
        events: [
          ...opened.map((row) => ({ kind: 'started' as const, fault: toFaultDto(row) })),
          ...cleared.map((row) => ({ kind: 'cleared' as const, fault: toFaultDto(row) })),
        ],
        reading: toReadingDto(inserted),
        board: boardAfter(false),
      }
    })

  return {
    ingestReading: async ({ post, receivedAt }) => {
      try {
        return await ingestOnce(post, receivedAt)
      } catch (error) {
        // A second open row of one type hit the partial index: run it once more.
        if (pgErrorCode(error) !== UNIQUE_VIOLATION) throw error
        return ingestOnce(post, receivedAt)
      }
    },

    faultDetail: async (id) => {
      const [fault] = await db.select().from(faults).where(eq(faults.id, id)).limit(1)
      if (fault === undefined) return null
      const readingById = async (readingId: number | null) => {
        if (readingId === null) return null
        const [row] = await db.select().from(readings).where(eq(readings.id, readingId)).limit(1)
        return row === undefined ? null : toReadingDto(row)
      }
      const [openReading, clearReading] = await Promise.all([
        readingById(fault.openReadingId),
        readingById(fault.clearReadingId),
      ])
      return { fault: toFaultDto(fault), openReading, clearReading }
    },

    listFaults: async ({ cursor, limit, demo }) => {
      const rows = await db
        .select()
        .from(faults)
        .where(
          and(
            cursor === undefined ? undefined : lt(faults.id, cursor),
            demo === undefined ? undefined : eq(faults.demo, demo),
          ),
        )
        .orderBy(desc(faults.id))
        .limit(limit + 1)
      return toFaultPage(rows.map(toFaultDto), limit)
    },

    upsertSubscription: (body, now, platform) =>
      db.transaction(async (tx) => {
        await tx
          .insert(pushSubscriptions)
          .values({
            endpoint: body.endpoint,
            p256dh: body.keys.p256dh,
            auth: body.keys.auth,
            locale: body.locale,
            platform,
            createdAt: now,
            lastSeenAt: now,
          })
          .onConflictDoUpdate({
            target: pushSubscriptions.endpoint,
            set: {
              p256dh: body.keys.p256dh,
              auth: body.keys.auth,
              locale: body.locale,
              platform,
              lastSeenAt: now,
            },
          })
        // Keep the newest 50; the oldest last_seen_at goes first, ties by lowest id.
        const keep = tx
          .select({ id: pushSubscriptions.id })
          .from(pushSubscriptions)
          .orderBy(desc(pushSubscriptions.lastSeenAt), desc(pushSubscriptions.id))
          .limit(SUBSCRIPTION_CAP)
        await tx.delete(pushSubscriptions).where(notInArray(pushSubscriptions.id, keep))
      }),

    deleteSubscription: async (endpoint) => {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint))
    },

    listSubscriptions: () =>
      db
        .select({
          id: pushSubscriptions.id,
          platform: pushSubscriptions.platform,
          endpoint: pushSubscriptions.endpoint,
          p256dh: pushSubscriptions.p256dh,
          auth: pushSubscriptions.auth,
          locale: pushSubscriptions.locale,
        })
        .from(pushSubscriptions),

    markPushSent: async (faultId, at) => {
      await db
        .update(faults)
        .set({ pushSentAt: at })
        .where(and(eq(faults.id, faultId), isNull(faults.pushSentAt)))
    },

    recordPushSend: async (row) => {
      await db.insert(pushSends).values(row)
    },

    isFaultCleared: async (faultId) => {
      const [row] = await db
        .select({ cleared: sql<boolean>`${faults.clearedAt} is not null` })
        .from(faults)
        .where(eq(faults.id, faultId))
      return row?.cleared ?? true
    },

    faultsAwaitingPush: async (since) => {
      const rows = await db
        .select()
        .from(faults)
        .where(
          and(isNull(faults.clearedAt), isNull(faults.pushSentAt), gte(faults.openedAt, since)),
        )
      return rows.map(toFaultDto)
    },

    readingSeries: async (range, now) => {
      const window = seriesWindow(range, now)
      const [rows, faultRows] = await Promise.all([
        seriesBucketsQuery(db, window),
        seriesFaultsQuery(db, window),
      ])
      const typed: readonly BucketRow[] = rows
      return toReadingSeries({
        range,
        window,
        rows: typed,
        orderedFaults: faultRows.map(toFaultDto),
      })
    },

    snapshot: async () => {
      const [[state], [latest], open] = await Promise.all([
        db.select().from(boardState).where(eq(boardState.id, 1)).limit(1),
        db.select().from(readings).orderBy(desc(readings.id)).limit(1),
        db.select().from(faults).where(isNull(faults.clearedAt)).orderBy(desc(faults.id)),
      ])
      return {
        board: toBoardStatus({
          lastSeenAt: state?.lastSeenAt ?? null,
          dark: latest?.dark ?? false,
          demo: state?.lastDemo ?? false,
          limits: state?.limits ?? null,
          offlineOpen: open.some((row) => row.type === 'offline'),
        }),
        reading: latest === undefined ? null : toReadingDto(latest),
        openFaults: open.map(toFaultDto),
      }
    },

    loadSettings: async () => {
      const [row] = await db.select().from(settings).where(eq(settings.id, 1))
      // Row 1 is seeded by migration 0000.
      if (!row) throw new Error('settings row missing: run the migrations')
      return settingsFromRow(row)
    },

    saveSettings: async (values) => {
      const rounded = roundBoardLimits(values)
      const [row] = await db
        .update(settings)
        .set({
          overheatC: rounded.ot,
          lowOutputW: rounded.lo,
          shadingPct: rounded.sh,
          offlineAfterS: Math.round(values.offlineAfterS),
          updatedAt: sql`now()`,
        })
        .where(eq(settings.id, 1))
        .returning()
      if (!row) throw new Error('settings row missing: run the migrations')
      return settingsFromRow(row)
    },

    tickOffline: ({ now, bootAt, offlineAfterS }) =>
      db.transaction(async (tx) => {
        // The same lock as a POST, so a reading and the timer never race.
        const [state] = await tx.select().from(boardState).where(eq(boardState.id, 1)).for('update')
        const [offlineRow] = await tx
          .select({ id: faults.id })
          .from(faults)
          .where(and(eq(faults.type, 'offline'), isNull(faults.clearedAt)))

        const plan = planOffline({
          now,
          bootAt,
          offlineAfterS,
          lastSeenAt: state?.lastSeenAt ?? null,
          lastDemo: state?.lastDemo ?? false,
          offlineOpen: offlineRow !== undefined,
        })
        if (plan === null) return null

        const [opened] = await tx.insert(faults).values(plan).returning()
        if (opened === undefined) return null
        const [latest] = await tx
          .select({ dark: readings.dark })
          .from(readings)
          .orderBy(desc(readings.id))
          .limit(1)
        return {
          fault: toFaultDto(opened),
          board: toBoardStatus({
            lastSeenAt: state?.lastSeenAt ?? null,
            dark: latest?.dark ?? false,
            demo: state?.lastDemo ?? false,
            limits: state?.limits ?? null,
            offlineOpen: true,
          }),
        }
      }),
  }
}
