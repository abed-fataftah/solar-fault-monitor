// An in memory `Store` for route and dispatcher tests (spec 0005): the same
// `planTransitions`, the same answers, no database. Test only; never imported
// by index.ts.
import {
  BOARD_FAULT_BITS,
  SERIES_FAULT_LIMIT,
  decodeFlags,
  type BoardFaultType,
  type FaultType,
  type Limits,
  roundBoardLimits,
} from '@solar/shared'
import type { FaultRow, PushSendRow, ReadingRow } from '../db/schema.ts'
import type { Subscription } from '../push/types.ts'
import {
  bucketRows,
  faultInWindow,
  seriesFaultOrder,
  seriesWindow,
  toReadingSeries,
} from '../charts/series.ts'
import { toFaultPage } from '../faults/page.ts'
import { settingsFromRow, type SettingsRowValues } from '../limits/settings-state.ts'
import { toBoardStatus } from '../live/board.ts'
import { planOffline } from '../offline/offline.ts'
import { toFaultDto, toReadingDto } from './dto.ts'
import { SUBSCRIPTION_CAP, type Store } from './store.ts'
import { planTransitions } from './transitions.ts'

type StoredSubscription = Subscription & { readonly lastSeenAt: Date }

export type MemoryState = {
  readings: readonly ReadingRow[]
  faults: readonly FaultRow[]
  subscriptions: readonly StoredSubscription[]
  pushSends: readonly PushSendRow[]
  board: {
    lastSeenAt: Date | null
    lastDemo: boolean
    limits: Limits | null
    limitsUpdatedAt: Date | null
  }
  nextId: number
  offlineAfterS: number
  /** The limits set from the app (spec 0014); `offlineAfterS` above is the fourth setting. */
  limitsSet: Omit<SettingsRowValues, 'offlineAfterS'>
}

const isBoardType = (type: FaultType): type is BoardFaultType =>
  (BOARD_FAULT_BITS as readonly string[]).includes(type)

/** Returns the store and its state, which tests read (and may seed). */
export const createMemoryStore = (): { readonly store: Store; readonly state: MemoryState } => {
  const state: MemoryState = {
    readings: [],
    faults: [],
    subscriptions: [],
    pushSends: [],
    board: { lastSeenAt: null, lastDemo: false, limits: null, limitsUpdatedAt: null },
    nextId: 1,
    offlineAfterS: 30,
    limitsSet: { overheatC: null, lowOutputW: null, shadingPct: null, updatedAt: null },
  }
  const takeId = (): number => {
    const id = state.nextId
    state.nextId = id + 1
    return id
  }

  const openOffline = (): FaultRow | undefined =>
    state.faults.find((row) => row.type === 'offline' && row.clearedAt === null)
  const latestReading = (): ReadingRow | undefined => state.readings.at(-1)
  const board = () =>
    toBoardStatus({
      lastSeenAt: state.board.lastSeenAt,
      dark: latestReading()?.dark ?? false,
      demo: state.board.lastDemo,
      limits: state.board.limits,
      offlineOpen: openOffline() !== undefined,
    })

  const store: Store = {
    ingestReading: async ({ post, receivedAt }) => {
      const { dark, demo } = decodeFlags(post.flags)
      const duplicate = state.readings.some(
        (row) => row.sessionId === post.sessionId && row.seq === post.seq,
      )
      state.board = {
        ...state.board,
        lastSeenAt: receivedAt,
        lastDemo: demo,
        ...(post.limits === undefined ? {} : { limits: post.limits, limitsUpdatedAt: receivedAt }),
      }
      if (duplicate) {
        return {
          duplicate: true,
          events: [],
          reading: null,
          board: toBoardStatus({
            lastSeenAt: receivedAt,
            dark,
            demo,
            limits: state.board.limits,
            offlineOpen: openOffline() !== undefined,
          }),
        }
      }

      const reading: ReadingRow = {
        id: takeId(),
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
      }
      state.readings = [...state.readings, reading]

      const plan = planTransitions({
        openFaults: state.faults.flatMap((row) =>
          row.clearedAt === null && isBoardType(row.type)
            ? [{ id: row.id, type: row.type, worstValue: row.worstValue }]
            : [],
        ),
        post,
        readingId: reading.id,
        receivedAt,
        limits: state.board.limits,
      })

      const opened: readonly FaultRow[] = plan.open.map((fault) => ({
        ...fault,
        id: takeId(),
        pushSentAt: null,
        clearedAt: null,
        clearReadingId: null,
      }))
      const worse = new Map(plan.worse.map(({ id, worstValue }) => [id, worstValue]))
      const offline = openOffline()
      const clearIds = new Set([
        ...plan.clear.map(({ id }) => id),
        ...(offline === undefined ? [] : [offline.id]),
      ])
      state.faults = [
        ...state.faults.map((row) =>
          clearIds.has(row.id)
            ? { ...row, clearedAt: receivedAt, clearReadingId: reading.id }
            : worse.has(row.id)
              ? { ...row, worstValue: worse.get(row.id) ?? row.worstValue }
              : row,
        ),
        ...opened,
      ]
      const cleared = state.faults.filter((row) => clearIds.has(row.id))
      return {
        duplicate: false,
        events: [
          ...opened.map((row) => ({ kind: 'started' as const, fault: toFaultDto(row) })),
          ...cleared.map((row) => ({ kind: 'cleared' as const, fault: toFaultDto(row) })),
        ],
        reading: toReadingDto(reading),
        board: board(),
      }
    },

    faultDetail: async (id) => {
      const fault = state.faults.find((row) => row.id === id)
      if (fault === undefined) return null
      const reading = (readingId: number | null) => {
        const row = state.readings.find((r) => r.id === readingId)
        return row === undefined ? null : toReadingDto(row)
      }
      return {
        fault: toFaultDto(fault),
        openReading: reading(fault.openReadingId),
        clearReading: reading(fault.clearReadingId),
      }
    },

    listFaults: async ({ cursor, limit, demo }) =>
      toFaultPage(
        state.faults
          .filter(
            (row) =>
              (cursor === undefined || row.id < cursor) &&
              (demo === undefined || row.demo === demo),
          )
          .toSorted((a, b) => b.id - a.id)
          .slice(0, limit + 1)
          .map(toFaultDto),
        limit,
      ),

    upsertSubscription: async (body, now, platform) => {
      const existing = state.subscriptions.find((sub) => sub.endpoint === body.endpoint)
      const row: StoredSubscription = {
        id: existing?.id ?? takeId(),
        platform,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        locale: body.locale,
        lastSeenAt: now,
      }
      const all = [...state.subscriptions.filter((sub) => sub.endpoint !== body.endpoint), row]
      state.subscriptions = all
        .toSorted((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime() || b.id - a.id)
        .slice(0, SUBSCRIPTION_CAP)
    },

    deleteSubscription: async (endpoint) => {
      const gone = state.subscriptions.find((sub) => sub.endpoint === endpoint)
      state.subscriptions = state.subscriptions.filter((sub) => sub.endpoint !== endpoint)
      // on delete set null, like push_sends.subscription_id
      state.pushSends = state.pushSends.map((row) =>
        gone !== undefined && row.subscriptionId === gone.id
          ? { ...row, subscriptionId: null }
          : row,
      )
    },

    listSubscriptions: async () =>
      state.subscriptions.map(({ id, platform, endpoint, p256dh, auth, locale }) => ({
        id,
        platform,
        endpoint,
        p256dh,
        auth,
        locale,
      })),

    markPushSent: async (faultId, at) => {
      state.faults = state.faults.map((row) =>
        row.id === faultId && row.pushSentAt === null ? { ...row, pushSentAt: at } : row,
      )
    },

    recordPushSend: async (row) => {
      // Like the foreign key: a deleted subscription leaves null.
      const subscriptionId = state.subscriptions.some((s) => s.id === row.subscriptionId)
        ? (row.subscriptionId ?? null)
        : null
      state.pushSends = [
        ...state.pushSends,
        {
          id: takeId(),
          faultId: row.faultId,
          subscriptionId,
          platform: row.platform,
          event: row.event,
          attempt: row.attempt,
          sentAt: row.sentAt,
          statusCode: row.statusCode ?? null,
          accepted: row.accepted,
        },
      ]
    },

    isFaultCleared: async (faultId) =>
      state.faults.find((row) => row.id === faultId)?.clearedAt !== null,

    faultsAwaitingPush: async (since) =>
      state.faults
        .filter((row) => row.clearedAt === null && row.pushSentAt === null && row.openedAt >= since)
        .map(toFaultDto),

    readingSeries: async (range, now) => {
      const window = seriesWindow(range, now)
      const ordered = state.faults
        .map(toFaultDto)
        .filter((fault) => faultInWindow(fault, window))
        .toSorted(seriesFaultOrder)
        .slice(0, SERIES_FAULT_LIMIT + 1)
      return toReadingSeries({
        range,
        window,
        rows: bucketRows(state.readings, window),
        orderedFaults: ordered,
      })
    },

    snapshot: async () => {
      const latest = latestReading()
      return {
        board: board(),
        reading: latest === undefined ? null : toReadingDto(latest),
        openFaults: state.faults
          .filter((row) => row.clearedAt === null)
          .toSorted((a, b) => b.id - a.id)
          .map(toFaultDto),
      }
    },

    loadSettings: async () =>
      settingsFromRow({ ...state.limitsSet, offlineAfterS: state.offlineAfterS }),

    saveSettings: async (values) => {
      const rounded = roundBoardLimits(values)
      state.offlineAfterS = Math.round(values.offlineAfterS)
      state.limitsSet = {
        overheatC: rounded.ot,
        lowOutputW: rounded.lo,
        shadingPct: rounded.sh,
        updatedAt: new Date(),
      }
      return settingsFromRow({ ...state.limitsSet, offlineAfterS: state.offlineAfterS })
    },

    tickOffline: async ({ now, bootAt, offlineAfterS }) => {
      const plan = planOffline({
        now,
        bootAt,
        offlineAfterS,
        lastSeenAt: state.board.lastSeenAt,
        lastDemo: state.board.lastDemo,
        offlineOpen: openOffline() !== undefined,
      })
      if (plan === null) return null
      const row: FaultRow = {
        ...plan,
        id: takeId(),
        pushSentAt: null,
        clearedAt: null,
        clearReadingId: null,
      }
      state.faults = [...state.faults, row]
      return { fault: toFaultDto(row), board: board() }
    },
  }

  return { store, state }
}
