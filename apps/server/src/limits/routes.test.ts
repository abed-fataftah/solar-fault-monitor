import {
  API_ROUTES,
  LimitsViewSchema,
  ReadingPostResponseSchema,
  type ApiError,
  type ReadingPost,
  type SseEvent,
} from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { createApp, type AppDeps } from '../app.ts'
import { createMemoryEvalStore } from '../eval/memory-store.ts'
import { createLiveHub } from '../live/hub.ts'
import type { Log } from '../log.ts'
import { runOfflineTick, seenFrom } from '../offline/timer.ts'
import { createMemoryStore } from '../readings/memory-store.ts'
import { TEST_ADMIN_KEY, freshSettings, manualClock, recordingPush, silentLog } from '../testing.ts'

const DEVICE_KEY = 'test-device-key-0123456789abcdef-xyz'
const BOARD_LIMITS = { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 }
const SAVE = { ot: 35, lo: 2.5, sh: 30, offlineAfterS: 30 }

const setup = (over: Partial<AppDeps> = {}) => {
  const { store, state } = createMemoryStore()
  const push = recordingPush()
  const clock = manualClock('2026-12-05T10:00:00.000Z')
  const live = createLiveHub()
  const heard: SseEvent[] = []
  live.subscribe((event) => heard.push(event))
  const logged: { msg: string; fields: unknown }[] = []
  const log: Log = { ...silentLog, info: (msg, fields) => logged.push({ msg, fields }) }
  const settings = freshSettings()
  const app = createApp({
    adminKey: TEST_ADMIN_KEY,
    settings,
    deviceKey: DEVICE_KEY,
    evalStore: createMemoryEvalStore(state).store,
    bootedAt: new Date('2026-12-05T09:00:00.000Z'),
    store,
    push,
    live,
    now: clock.now,
    log,
    ...over,
  })
  return { app, store, state, push, clock, live, heard, logged, settings }
}

type App = ReturnType<typeof setup>['app']

const put = (app: App, body: unknown, key: string | null = TEST_ADMIN_KEY) =>
  app.request(API_ROUTES.limits, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...(key === null ? {} : { 'X-Admin-Key': key }),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const reading = (seq: number, limits: ReadingPost['limits'] = BOARD_LIMITS): ReadingPost => ({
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
  ...(limits === undefined ? {} : { limits }),
})

const post = async (app: App, body: ReadingPost) => {
  const res = await app.request(API_ROUTES.readings, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Key': DEVICE_KEY },
    body: JSON.stringify(body),
  })
  expect(res.status).toBe(200)
  const json: unknown = await res.json()
  return { raw: json, body: ReadingPostResponseSchema.parse(json) }
}

describe('GET /api/limits (AC-3)', () => {
  it('is public and answers the board own limits before any save', async () => {
    const res = await setup().app.request(API_ROUTES.limits)
    expect(res.status).toBe(200)
    expect(LimitsViewSchema.parse(await res.json())).toEqual({
      set: null,
      offlineAfterS: 30,
      updatedAt: null,
    })
  })

  it('serves from memory without touching the store', async () => {
    const ctx = setup()
    const failing = { ...ctx.store, loadSettings: () => Promise.reject(new Error('asleep')) }
    const { app } = setup({ store: failing })
    expect((await app.request(API_ROUTES.limits)).status).toBe(200)
  })
})

describe('PUT /api/limits (AC-4)', () => {
  it('answers 401 without a key or with a wrong one, before reading the body, and changes nothing', async () => {
    const { app, state, heard } = setup()
    for (const key of [null, 'wrong-key']) {
      const res = await put(app, 'not json', key)
      expect(res.status).toBe(401)
      expect((await res.json()) as ApiError).toEqual({ ok: false, error: 'unauthorized' })
    }
    expect(state.limitsSet.overheatC).toBeNull()
    expect(heard).toEqual([])
  })

  it('answers 413 for a body over 1 KB', async () => {
    const res = await put(setup().app, { ...SAVE, pad: 'x'.repeat(1100) })
    expect(res.status).toBe(413)
  })

  it('answers 422 with the field named for an off step or out of range value', async () => {
    const { app } = setup()
    for (const [body, field] of [
      [{ ...SAVE, lo: 2.53 }, 'lo'],
      [{ ...SAVE, offlineAfterS: 5 }, 'offlineAfterS'],
      [{ ...SAVE, ot: 95 }, 'ot'],
    ] as const) {
      const res = await put(app, body)
      expect(res.status).toBe(422)
      const json = (await res.json()) as ApiError
      expect(json.error).toBe('invalid_body')
      expect(json.issues?.map((issue) => issue.path)).toEqual([[field]])
    }
  })

  it('saves all four, replaces memory, streams a limits event, logs without the key, and answers the view', async () => {
    const { app, state, heard, logged, settings } = setup()
    const res = await put(app, { ...SAVE, lo: 2.55 })
    expect(res.status).toBe(200)
    const view = LimitsViewSchema.parse(await res.json())
    expect(view).toMatchObject({ set: { ot: 35, lo: 2.55, sh: 30 }, offlineAfterS: 30 })
    expect(view.updatedAt).not.toBeNull()

    expect(state.limitsSet).toMatchObject({ overheatC: 35, lowOutputW: 2.55, shadingPct: 30 })
    expect(settings.get().set).toEqual({ ot: 35, lo: 2.55, sh: 30 })
    expect(heard).toEqual([{ event: 'limits', data: view }])
    expect(logged).toEqual([
      { msg: 'limits', fields: { ot: 35, lo: 2.55, sh: 30, offlineAfterS: 30 } },
    ])
    expect(JSON.stringify(logged)).not.toContain(TEST_ADMIN_KEY)

    const read = LimitsViewSchema.parse(await (await app.request(API_ROUTES.limits)).json())
    expect(read).toEqual(view)
  })

  it('a failed update answers 5xx and leaves memory and the stream unchanged', async () => {
    const ctx = setup()
    const failing = { ...ctx.store, saveSettings: () => Promise.reject(new Error('timeout')) }
    const { app, settings, heard } = setup({ store: failing })
    const res = await put(app, SAVE)
    expect(res.status).toBe(500)
    expect(settings.get()).toEqual({ set: null, offlineAfterS: 30, updatedAt: null })
    expect(heard).toEqual([])
  })

  it('lets the app origin preflight a PUT with X-Admin-Key', async () => {
    const { app } = setup({ appOrigin: 'https://app.example' })
    const res = await app.request(API_ROUTES.limits, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://app.example',
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'content-type,x-admin-key',
      },
    })
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example')
    expect(res.headers.get('access-control-allow-methods')).toContain('PUT')
    expect(res.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-admin-key')
  })
})

describe('limits in the POST /api/readings answer (AC-5)', () => {
  it('sends nothing while no limits are set', async () => {
    const { app } = setup()
    const { raw } = await post(app, reading(1))
    expect(raw).toEqual({ ok: true, duplicate: false })
  })

  it('sends the set limits while the board reports others, duplicates too, and stops once it confirms', async () => {
    const { app } = setup()
    await put(app, SAVE)

    const first = await post(app, reading(1))
    expect(first.body.limits).toEqual({ ot: 35, lo: 2.5, sh: 30 })
    const duplicate = await post(app, reading(1))
    expect(duplicate.body).toEqual({
      ok: true,
      duplicate: true,
      limits: { ot: 35, lo: 2.5, sh: 30 },
    })

    const confirmed = await post(app, reading(2, { ...BOARD_LIMITS, ot: 35 }))
    expect(confirmed.raw).toEqual({ ok: true, duplicate: false })
  })

  it('sends them when the board has not reported limits yet', async () => {
    const { app } = setup()
    await put(app, SAVE)
    expect((await post(app, reading(1, undefined))).body.limits).toEqual({
      ot: 35,
      lo: 2.5,
      sh: 30,
    })
  })

  it('compares after rounding: a stored 2.55 against a reported 2.55 sends nothing', async () => {
    const { app, settings } = setup()
    settings.replace({ set: { ot: 50, lo: 2.5499999, sh: 30 }, offlineAfterS: 30, updatedAt: null })
    const { raw } = await post(app, reading(1, { ...BOARD_LIMITS, lo: 2.55 }))
    expect(raw).toEqual({ ok: true, duplicate: false })
  })
})

describe('offline time is live (AC-9)', () => {
  it('a save from 30 to 15 s opens offline on the first tick past 15 s of silence', async () => {
    const ctx = setup()
    const { app, store, push, live, clock, settings } = ctx
    const bootAt = clock.now()
    const deps = {
      store,
      push,
      live,
      now: clock.now,
      log: silentLog,
      offlineAfterS: () => settings.get().offlineAfterS,
      bootAt,
    }
    await post(app, reading(1))
    const seen = { value: seenFrom((await store.snapshot()).board) }
    live.watchBoard((board) => {
      seen.value = seenFrom(board)
    })

    clock.advance(16_000)
    await runOfflineTick(deps, seen.value)
    expect(push.events).toEqual([])

    await put(app, { ...SAVE, offlineAfterS: 15 })
    await runOfflineTick(deps, seen.value)
    expect(push.events.map((event) => [event.kind, event.fault.type])).toEqual([
      ['started', 'offline'],
    ])
  })
})
