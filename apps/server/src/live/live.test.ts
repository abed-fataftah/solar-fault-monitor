import {
  API_ROUTES,
  LiveSnapshotSchema,
  SseEventSchema,
  type BoardStatus,
  type ReadingPost,
  type SseEvent,
} from '@solar/shared'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../app.ts'
import { runOfflineTick, seenFrom } from '../offline/timer.ts'
import { createMemoryStore } from '../readings/memory-store.ts'
import { createMemoryEvalStore } from '../eval/memory-store.ts'
import { manualClock, recordingPush, silentLog, TEST_ADMIN_KEY, freshSettings } from '../testing.ts'
import { createLiveHub, LIVE_CLIENT_CAP, sameBoard } from './hub.ts'
import { PING_MS } from './routes.ts'

const DEVICE_KEY = 'test-device-key-0123456789abcdef-xyz'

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
  limits: { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 },
  ...over,
})

const setup = () => {
  const { store, state } = createMemoryStore()
  const push = recordingPush()
  const live = createLiveHub()
  const clock = manualClock('2026-12-03T10:00:00.000Z')
  const app = createApp({
    adminKey: TEST_ADMIN_KEY,
    settings: freshSettings(),
    deviceKey: DEVICE_KEY,
    evalStore: createMemoryEvalStore(state).store,
    bootedAt: new Date('2026-12-03T09:00:00.000Z'),
    store,
    push,
    live,
    now: clock.now,
    log: silentLog,
  })
  const post = (body: ReadingPost) =>
    app.request(API_ROUTES.readings, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Key': DEVICE_KEY },
      body: JSON.stringify(body),
    })
  const heard: SseEvent[] = []
  live.subscribe((event) => heard.push(event))
  return { app, store, state, push, live, clock, post, heard }
}

const board = (over: Partial<BoardStatus> = {}): BoardStatus => ({
  online: true,
  lastSeenAt: '2026-12-03T10:00:00.000Z',
  dark: false,
  demo: false,
  limits: null,
  ...over,
})

describe('GET /api/readings/latest (AC-2, AC-4)', () => {
  it('answers an empty snapshot before any reading', async () => {
    const { app } = setup()
    const res = await app.request(API_ROUTES.latest)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const body = LiveSnapshotSchema.parse(await res.json())
    expect(body).toEqual({
      board: { online: false, lastSeenAt: null, dark: false, demo: false, limits: null },
      reading: null,
      openFaults: [],
    })
  })

  it('answers the latest reading with wattage, the board and open faults', async () => {
    const { app, post } = setup()
    await post(reading(1))
    await post(reading(2, { faultMask: 1, faultAgesMs: [1500], tempC: 55, flags: 1 }))
    const body = LiveSnapshotSchema.parse(await (await app.request(API_ROUTES.latest)).json())
    expect(body.reading).toMatchObject({ tempC: 55, wattageW: 10.33, dark: true })
    expect(body.board).toMatchObject({ online: true, dark: true })
    expect(body.openFaults.map((f) => f.type)).toEqual(['overheat'])
  })
})

describe('POST /api/readings fans out to the stream (AC-1)', () => {
  it('sends the reading, each fault change, and the board once until it changes', async () => {
    const { post, heard } = setup()
    await post(reading(1))
    await post(reading(2, { tempC: 33 }))
    await post(reading(3, { faultMask: 1, faultAgesMs: [1000], tempC: 52 }))
    expect(heard.map((e) => e.event)).toEqual(['reading', 'board', 'reading', 'reading', 'fault'])
    const last = heard.at(-1)
    expect(last?.event === 'fault' && last.data.type).toBe('overheat')
  })

  it('sends nothing for a duplicate', async () => {
    const { post, heard } = setup()
    await post(reading(1))
    heard.length = 0
    await post(reading(1))
    expect(heard).toEqual([])
  })
})

/** The timer as it runs: memory moved by every POST, store asked only when due. */
const timer = async (ctx: ReturnType<typeof setup>, store = ctx.store) => {
  const { push, live, clock } = ctx
  const deps = { store, push, live, now: clock.now, log: silentLog, offlineAfterS: () => 30 }
  const seen = { value: seenFrom((await ctx.store.snapshot()).board) }
  live.watchBoard((status) => {
    seen.value = seenFrom(status)
  })
  const bootAt = clock.now()
  return () => runOfflineTick({ ...deps, bootAt }, seen.value)
}

describe('offline timer (AC-3, AC-5)', () => {
  it('opens offline after silence, streams and pushes it, and the next reading clears it', async () => {
    const ctx = setup()
    const { app, push, clock, post, heard } = ctx
    const tick = await timer(ctx)
    await post(reading(1))

    clock.advance(30_000)
    await tick()
    expect(push.events).toEqual([])

    clock.advance(5000)
    await tick()
    expect(push.events.map((e) => [e.kind, e.fault.type])).toEqual([['started', 'offline']])
    expect(heard.slice(-2).map((e) => e.event)).toEqual(['fault', 'board'])
    const snap = LiveSnapshotSchema.parse(await (await app.request(API_ROUTES.latest)).json())
    expect(snap.board.online).toBe(false)

    clock.advance(5000)
    await tick()
    expect(push.events).toHaveLength(1)

    await post(reading(2))
    expect(push.events.map((e) => [e.kind, e.fault.type])).toEqual([
      ['started', 'offline'],
      ['cleared', 'offline'],
    ])
    expect(heard.at(-1)).toMatchObject({ event: 'board', data: { online: true } })
  })

  it('a duplicate does not clear offline', async () => {
    const ctx = setup()
    const tick = await timer(ctx)
    await ctx.post(reading(1))
    ctx.clock.advance(40_000)
    await tick()
    await ctx.post(reading(1))
    expect((await ctx.store.snapshot()).board.online).toBe(false)
  })

  it('leaves the database alone while the board is fresh, before any reading, and once offline', async () => {
    const ctx = setup()
    const calls = { count: 0 }
    const counting = {
      tickOffline: (tick: Parameters<typeof ctx.store.tickOffline>[0]) => {
        calls.count += 1
        return ctx.store.tickOffline(tick)
      },
    }
    const tick = await timer(ctx, { ...ctx.store, ...counting })
    ctx.clock.advance(60_000)
    await tick()
    expect(calls.count).toBe(0)

    await ctx.post(reading(1))
    for (const _ of [1, 2, 3, 4, 5, 6]) {
      ctx.clock.advance(5000)
      await tick()
    }
    expect(calls.count).toBe(0)

    ctx.clock.advance(5000)
    await tick()
    expect(calls.count).toBe(1)
    for (const _ of [1, 2, 3]) {
      ctx.clock.advance(5000)
      await tick()
    }
    expect(calls.count).toBe(1)
  })
})

describe('GET /api/stream', () => {
  it('opens an event stream and writes published events as SSE', async () => {
    const { app, post } = setup()
    const controller = new AbortController()
    const res = await app.request(API_ROUTES.stream, { signal: controller.signal })
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toContain('text/event-stream')
    const reader = res.body?.getReader()
    if (reader === undefined) throw new Error('no body')
    const decoder = new TextDecoder()
    const read = async (until: string): Promise<string> => {
      const chunks: string[] = []
      while (!chunks.join('').includes(until)) {
        const { value, done } = await reader.read()
        if (done) break
        chunks.push(decoder.decode(value))
      }
      return chunks.join('')
    }

    expect(await read(': connected')).toContain(': connected')
    await post(reading(1))
    const text = await read('event: board')
    const dataLine = text.split('\n').find((line) => line.startsWith('data: {"id"'))
    const parsed = SseEventSchema.parse({
      event: 'reading',
      data: JSON.parse(dataLine?.slice('data: '.length) ?? 'null'),
    })
    expect(parsed.data).toMatchObject({ tempC: 31.5 })
    controller.abort()
    await reader.cancel()
  })

  it('AC-6: sends a named ping event every 20 s while nothing else happens', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const { app } = setup()
      const controller = new AbortController()
      const res = await app.request(API_ROUTES.stream, { signal: controller.signal })
      const reader = res.body?.getReader()
      if (reader === undefined) throw new Error('no body')
      const decoder = new TextDecoder()
      const chunks: string[] = []
      const readUntil = async (until: string): Promise<string> => {
        while (!chunks.join('').includes(until)) {
          const { value, done } = await reader.read()
          if (done) break
          chunks.push(decoder.decode(value))
        }
        return chunks.join('')
      }

      await readUntil(': connected')
      await vi.advanceTimersByTimeAsync(PING_MS - 1)
      expect(chunks.join('')).not.toContain('event: ping')
      await vi.advanceTimersByTimeAsync(1)
      const text = await readUntil('event: ping')
      expect(text).toContain('event: ping\ndata: {}\n')
      expect(text).not.toContain('heartbeat')
      controller.abort()
      await reader.cancel()
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuses a stream past the client cap', async () => {
    const { app, live } = setup()
    for (let i = live.size(); i < LIVE_CLIENT_CAP; i += 1) live.subscribe(() => undefined)
    const res = await app.request(API_ROUTES.stream)
    expect(res.status).toBe(503)
  })
})

describe('sameBoard', () => {
  it('ignores lastSeenAt and compares online, dark, demo and limits', () => {
    expect(sameBoard(board(), board({ lastSeenAt: '2026-12-03T10:00:05.000Z' }))).toBe(true)
    expect(sameBoard(board(), board({ dark: true }))).toBe(false)
    expect(sameBoard(board(), board({ limits: { ot: 50 } }))).toBe(false)
  })
})
