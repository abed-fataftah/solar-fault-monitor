import {
  API_ROUTES,
  type ApiError,
  type FaultDetail,
  type FaultPage,
  type HealthResponse,
  type ReadingPost,
} from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { createApp, type AppDeps } from './app.ts'
import { createLiveHub } from './live/hub.ts'
import type { FaultRow } from './db/schema.ts'
import { createMemoryStore, type MemoryState } from './readings/memory-store.ts'
import { createMemoryEvalStore } from './eval/memory-store.ts'
import { manualClock, recordingPush, silentLog, TEST_ADMIN_KEY, freshSettings } from './testing.ts'

const DEVICE_KEY = 'test-device-key-0123456789abcdef-xyz'
const LIMITS = { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 }

const setup = (over: Partial<AppDeps> = {}) => {
  const { store, state } = createMemoryStore()
  const push = recordingPush()
  const clock = manualClock('2026-12-03T10:00:00.000Z')
  const app = createApp({
    adminKey: TEST_ADMIN_KEY,
    settings: freshSettings(),
    deviceKey: DEVICE_KEY,
    evalStore: createMemoryEvalStore(state).store,
    bootedAt: new Date('2026-12-03T09:00:00.000Z'),
    store,
    push,
    live: createLiveHub(),
    now: clock.now,
    log: silentLog,
    ...over,
  })
  return { app, state, push, clock }
}

const reading = (seq: number, over: Partial<ReadingPost> = {}): ReadingPost => ({
  v: 1,
  sessionId: '9f3c2a1b',
  seq,
  flags: 0,
  faultMask: 0,
  faultAgesMs: [],
  voltageV: 12.41,
  currentA: 0.832,
  tempC: 31.5,
  lightPct: 78,
  dustPct: 12,
  raw: { voltage: 512, current: 300, temp: 180, light: 800, dust: 120 },
  limits: LIMITS,
  ...over,
})

const postReading = (
  app: ReturnType<typeof setup>['app'],
  body: unknown,
  key: string | null = DEVICE_KEY,
) =>
  app.request(API_ROUTES.readings, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(key === null ? {} : { 'X-Device-Key': key }),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const postJson = (app: ReturnType<typeof setup>['app'], path: string, body: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

const subscription = (name: string, locale: 'ar' | 'en' = 'en') => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'p256', auth: 'auth' },
  locale,
})

describe('GET /api/health', () => {
  it('answers ok without touching the database', async () => {
    const res = await setup().app.request(API_ROUTES.health)

    expect(res.status).toBe(200)
    const body = (await res.json()) as HealthResponse
    expect(body.status).toBe('ok')
    expect(body.service).toBe('solar-server')
    expect(Number.isNaN(Date.parse(body.time))).toBe(false)
  })

  it('allows only the app origin through CORS', async () => {
    const { app } = setup({ appOrigin: 'https://app.example' })
    const res = await app.request(API_ROUTES.health, {
      headers: { Origin: 'https://app.example' },
    })

    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example')
  })
})

describe('POST /api/readings', () => {
  it('AC-4: answers 401 without a key or with a wrong one, even for a bad body, and writes nothing', async () => {
    const { app, state } = setup()
    for (const key of [null, 'wrong-key']) {
      const res = await postReading(app, { nonsense: true }, key)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ ok: false, error: 'unauthorized' })
    }
    expect(state.readings).toEqual([])
    expect(state.board.lastSeenAt).toBeNull()
  })

  it('AC-4: answers 413 for a body over 8 KB', async () => {
    const { app } = setup()
    const res = await postReading(app, { pad: 'x'.repeat(9000) })
    expect(res.status).toBe(413)
  })

  it('AC-4: answers 422 with issues for a body that fails the schema or is not JSON', async () => {
    const { app, push } = setup()
    const twoAges = await postReading(app, reading(1, { faultMask: 1, faultAgesMs: [1, 2] }))
    expect(twoAges.status).toBe(422)
    const body = (await twoAges.json()) as { error: string; issues: { path: unknown[] }[] }
    expect(body.error).toBe('invalid_reading')
    expect(body.issues.map((i) => i.path)).toContainEqual(['faultAgesMs'])

    expect((await postReading(app, '{not json')).status).toBe(422)
    expect(push.events).toEqual([])
  })

  it('AC-5, AC-6, AC-7: opens one overheat, raises worst_value, clears it, and pushes on transitions only', async () => {
    const { app, state, push, clock } = setup()

    expect(await (await postReading(app, reading(1))).json()).toEqual({
      ok: true,
      duplicate: false,
    })
    expect(push.events).toEqual([])

    clock.advance(5000)
    await postReading(app, reading(2, { faultMask: 1, faultAgesMs: [2050], tempC: 51 }))
    expect(state.faults).toHaveLength(1)
    const opened = state.faults[0]
    expect(opened).toMatchObject({
      type: 'overheat',
      triggerValue: 51,
      limitValue: 50,
      worstValue: 51,
      openedAt: clock.now(),
      detectedAt: new Date(clock.now().getTime() - 2050),
      clearedAt: null,
    })
    expect(push.events.map((e) => e.kind)).toEqual(['started'])

    clock.advance(1000)
    await postReading(app, reading(3, { faultMask: 1, faultAgesMs: [3050], tempC: 58 }))
    expect(state.faults[0]?.worstValue).toBe(58)
    expect(push.events).toHaveLength(1)

    clock.advance(20_000)
    await postReading(app, reading(4, { tempC: 46 }))
    expect(state.faults[0]?.clearedAt).toEqual(clock.now())
    expect(state.faults[0]?.clearReadingId).toBe(state.readings.at(-1)?.id)
    expect(push.events.map((e) => e.kind)).toEqual(['started', 'cleared'])
    expect(push.events[1]?.fault.clearedAt).toBe(clock.now().toISOString())
  })

  it('AC-5: stores a duplicate once, still updates last_seen_at, and runs no transitions', async () => {
    const { app, state, push, clock } = setup()
    const hot = reading(7, { faultMask: 1, faultAgesMs: [2000], tempC: 52 })
    await postReading(app, hot)
    clock.advance(3000)

    const again = await postReading(app, hot)
    expect(await again.json()).toEqual({ ok: true, duplicate: true })
    expect(state.readings).toHaveLength(1)
    expect(state.board.lastSeenAt).toEqual(clock.now())
    expect(push.events).toHaveLength(1)
  })

  it('AC-5: saves limits and last_demo, and keeps saved limits when a body leaves them out', async () => {
    const { app, state, clock } = setup()
    await postReading(app, reading(1, { flags: 0b10 }))
    expect(state.board).toMatchObject({
      limits: LIMITS,
      lastDemo: true,
      limitsUpdatedAt: clock.now(),
    })

    clock.advance(1000)
    const { limits: _omit, ...withoutLimits } = reading(2)
    await postReading(app, withoutLimits)
    expect(state.board.limits).toEqual(LIMITS)
    expect(state.board.lastDemo).toBe(false)
    expect(state.board.limitsUpdatedAt).toEqual(new Date('2026-12-03T10:00:00.000Z'))
  })

  it('a store failure answers 500 and the process keeps going', async () => {
    const { store } = createMemoryStore()
    const { app } = setup({
      store: { ...store, ingestReading: () => Promise.reject(new Error('db down')) },
    })
    const res = await postReading(app, reading(1))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ ok: false, error: 'internal' })
  })
})

describe('push subscriptions (AC-9)', () => {
  it('upserts on endpoint with the server time and keeps the locale up to date', async () => {
    const { app, state, clock } = setup()
    expect((await postJson(app, API_ROUTES.pushSubscribe, subscription('a'))).status).toBe(200)
    clock.advance(1000)
    await postJson(app, API_ROUTES.pushSubscribe, subscription('a', 'ar'))
    expect(state.subscriptions).toHaveLength(1)
    expect(state.subscriptions[0]).toMatchObject({ locale: 'ar', lastSeenAt: clock.now() })
  })

  it('keeps at most 50, dropping the oldest last_seen_at', async () => {
    const { app, state, clock } = setup()
    for (let i = 0; i < 51; i++) {
      await postJson(app, API_ROUTES.pushSubscribe, subscription(`s${i}`))
      clock.advance(1000)
    }
    expect(state.subscriptions).toHaveLength(50)
    expect(state.subscriptions.map((s) => s.endpoint)).not.toContain(subscription('s0').endpoint)
  })

  it('refuses an http or unknown host endpoint with 422', async () => {
    const { app, state } = setup()
    const http = { ...subscription('a'), endpoint: 'http://fcm.googleapis.com/fcm/send/a' }
    const internal = { ...subscription('a'), endpoint: 'https://10.0.0.1/push' }
    expect((await postJson(app, API_ROUTES.pushSubscribe, http)).status).toBe(422)
    expect((await postJson(app, API_ROUTES.pushSubscribe, internal)).status).toBe(422)
    expect((await postJson(app, API_ROUTES.pushSubscribe, { endpoint: 1 })).status).toBe(422)
    expect(state.subscriptions).toEqual([])
  })

  it('unsubscribes, and answers ok for an unknown endpoint too', async () => {
    const { app, state } = setup()
    await postJson(app, API_ROUTES.pushSubscribe, subscription('a'))
    const res = await postJson(app, API_ROUTES.pushUnsubscribe, {
      endpoint: subscription('a').endpoint,
    })
    expect(await res.json()).toEqual({ ok: true })
    expect(state.subscriptions).toEqual([])
    const unknown = await postJson(app, API_ROUTES.pushUnsubscribe, {
      endpoint: 'https://fcm.googleapis.com/fcm/send/nobody',
    })
    expect(await unknown.json()).toEqual({ ok: true })
    expect((await postJson(app, API_ROUTES.pushUnsubscribe, {})).status).toBe(422)
  })

  it('answers 413 for a push body over 4 KB, on every push route', async () => {
    const { app, state } = setup()
    const pad = 'x'.repeat(5000)
    for (const path of [
      API_ROUTES.pushSubscribe,
      API_ROUTES.pushUnsubscribe,
      API_ROUTES.pushReceipts,
    ]) {
      const res = await postJson(app, path, { ...subscription('a'), pad })
      expect(res.status).toBe(413)
      expect(await res.json()).toEqual({ ok: false, error: 'too_large' })
    }
    expect(state.subscriptions).toEqual([])
  })

  it('refuses keys or an endpoint longer than any real one with 422', async () => {
    const { app, state } = setup()
    const longKey = { ...subscription('a'), keys: { p256dh: 'k'.repeat(300), auth: 'a' } }
    const longEndpoint = { ...subscription('a'), endpoint: subscription('e'.repeat(2100)).endpoint }
    expect((await postJson(app, API_ROUTES.pushSubscribe, longKey)).status).toBe(422)
    expect((await postJson(app, API_ROUTES.pushSubscribe, longEndpoint)).status).toBe(422)
    expect(state.subscriptions).toEqual([])
  })
})

describe('GET /api/faults/:id (AC-10)', () => {
  it('returns the fault with its opening and clearing readings', async () => {
    const { app, state } = setup()
    await postReading(app, reading(1, { faultMask: 1, faultAgesMs: [2000], tempC: 52 }))
    await postReading(app, reading(2, { tempC: 40 }))
    const id = state.faults[0]?.id ?? 0

    const res = await app.request(API_ROUTES.fault(id))
    expect(res.status).toBe(200)
    const detail = (await res.json()) as FaultDetail
    expect(detail.fault).toMatchObject({
      id,
      type: 'overheat',
      severity: 'critical',
      metricUnit: '°C',
    })
    expect(detail.openReading?.tempC).toBe(52)
    expect(detail.openReading?.faultTypes).toEqual(['overheat'])
    expect(detail.clearReading?.tempC).toBe(40)
  })

  it('answers 404 for an unknown id and 422 for a non numeric one', async () => {
    const { app } = setup()
    const missing = await app.request(API_ROUTES.fault(999))
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ ok: false, error: 'not_found' })
    expect((await app.request('/api/faults/abc')).status).toBe(422)
    expect((await app.request('/api/faults/0')).status).toBe(422)
  })

  it('answers 422, not 500, for an id past the largest safe integer', async () => {
    const { app } = setup()
    expect((await app.request('/api/faults/99999999999999999999')).status).toBe(422)
    expect((await app.request('/api/faults/1e30')).status).toBe(422)
  })
})

/** Seeds `count` cleared faults straight into the memory store, ids 1 to count. */
const seedFaults = (
  state: MemoryState,
  count: number,
  demo: (id: number) => boolean = () => false,
) => {
  const rows: readonly FaultRow[] = Array.from({ length: count }, (_, index) => {
    const id = index + 1
    const at = new Date(Date.UTC(2026, 11, 1, 0, id))
    return {
      id,
      type: 'overheat',
      demo: demo(id),
      triggerValue: 52,
      limitValue: 50,
      worstValue: 55,
      detectedAt: at,
      openedAt: at,
      pushSentAt: null,
      clearedAt: new Date(at.getTime() + 30_000),
      openReadingId: null,
      clearReadingId: null,
    }
  })
  state.faults = rows
  state.nextId = count + 1
}

const getPage = async (app: ReturnType<typeof setup>['app'], query: string) => {
  const res = await app.request(`${API_ROUTES.faults}${query}`)
  expect(res.status).toBe(200)
  return (await res.json()) as FaultPage
}

describe('GET /api/faults (spec 0010, AC-1)', () => {
  it('pages 75 faults newest first as 30, 30 and 15', async () => {
    const { app, state } = setup()
    seedFaults(state, 75)

    const first = await getPage(app, '')
    expect(first.items.map((fault) => fault.id)).toEqual(
      Array.from({ length: 30 }, (_, i) => 75 - i),
    )
    expect(first.nextCursor).toBe(46)

    const second = await getPage(app, '?cursor=46')
    expect(second.items[0]?.id).toBe(45)
    expect(second.items).toHaveLength(30)
    expect(second.nextCursor).toBe(16)

    const third = await getPage(app, '?cursor=16')
    expect(third.items.map((fault) => fault.id)).toEqual(
      Array.from({ length: 15 }, (_, i) => 15 - i),
    )
    expect(third.nextCursor).toBeNull()
  })

  it('honours limit, and gives a null cursor when exactly limit rows remain', async () => {
    const { app, state } = setup()
    seedFaults(state, 4)
    const page = await getPage(app, '?limit=2')
    expect(page.items.map((fault) => fault.id)).toEqual([4, 3])
    expect(page.nextCursor).toBe(3)
    expect((await getPage(app, '?limit=2&cursor=3')).nextCursor).toBeNull()
    expect((await getPage(app, '?limit=4')).nextCursor).toBeNull()
  })

  it('filters by demo, and returns both when demo is left out', async () => {
    const { app, state } = setup()
    seedFaults(state, 6, (id) => id % 2 === 0)
    expect((await getPage(app, '?demo=false')).items.map((f) => f.id)).toEqual([5, 3, 1])
    expect((await getPage(app, '?demo=true')).items.map((f) => f.id)).toEqual([6, 4, 2])
    expect((await getPage(app, '')).items).toHaveLength(6)
  })

  it('includes open faults and maps rows like the detail route', async () => {
    const { app, state } = setup()
    await postReading(app, reading(1, { faultMask: 1, faultAgesMs: [2000], tempC: 52 }))
    const page = await getPage(app, '')
    expect(page.items).toHaveLength(1)
    const detail = (await (
      await app.request(API_ROUTES.fault(page.items[0]?.id ?? 0))
    ).json()) as FaultDetail
    expect(page.items[0]).toEqual(detail.fault)
    expect(page.items[0]?.clearedAt).toBeNull()
    expect(state.faults).toHaveLength(1)
  })

  it('answers 422 invalid_body with the issue path for a bad query', async () => {
    const { app } = setup()
    for (const [query, path] of [
      ['?limit=0', 'limit'],
      ['?limit=101', 'limit'],
      ['?cursor=abc', 'cursor'],
      ['?cursor=0', 'cursor'],
      ['?demo=maybe', 'demo'],
    ] as const) {
      const res = await app.request(`${API_ROUTES.faults}${query}`)
      const body = (await res.json()) as ApiError
      expect({
        query,
        status: res.status,
        error: body.error,
        path: body.issues?.[0]?.path,
      }).toEqual({ query, status: 422, error: 'invalid_body', path: [path] })
    }
  })

  it('has no POST route', async () => {
    const { app } = setup()
    expect((await postJson(app, API_ROUTES.faults, {})).status).toBe(404)
  })
})
