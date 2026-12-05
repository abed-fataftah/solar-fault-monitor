import {
  API_ROUTES,
  EvalReportDtoSchema,
  ScoredRunDtoSchema,
  type ReadingPost,
  type ScoredRunDto,
} from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { createApp } from '../app.ts'
import { createLiveHub } from '../live/hub.ts'
import { createPushDispatcher } from '../push/dispatch.ts'
import type { PushSender } from '../push/types.ts'
import { createMemoryStore } from '../readings/memory-store.ts'
import { manualClock, silentLog, TEST_ADMIN_KEY, freshSettings } from '../testing.ts'
import { createMemoryEvalStore } from './memory-store.ts'

const DEVICE_KEY = 'test-device-key-0123456789abcdef-xyz'
const EVAL_KEY = 'test-eval-key-0123456789abcdef-0123'
const LIMITS = { ot: 50, pc: 1, lo: 2.5, sh: 30, dk: 10 }
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8)'

const endpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`

const accepting: PushSender = async () => ({ outcome: 'accepted', statusCode: 201 })
const bodyOf = async (res: Response): Promise<Record<string, unknown>> =>
  (await res.json()) as Record<string, unknown>

const setup = (opts: { evalKey?: string | null } = {}) => {
  const { store, state } = createMemoryStore()
  const evalMemory = createMemoryEvalStore(state)
  const clock = manualClock('2026-12-05T10:00:00.000Z')
  const push = createPushDispatcher({
    store,
    send: accepting,
    now: clock.now,
    log: silentLog,
    schedule: () => undefined,
  })
  const evalKey = opts.evalKey === undefined ? EVAL_KEY : opts.evalKey
  const app = createApp({
    adminKey: TEST_ADMIN_KEY,
    settings: freshSettings(),
    deviceKey: DEVICE_KEY,
    ...(evalKey === null ? {} : { evalKey }),
    evalStore: evalMemory.store,
    bootedAt: new Date('2026-12-05T09:00:00.000Z'),
    store,
    push,
    live: createLiveHub(),
    now: clock.now,
    log: silentLog,
  })

  const call = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Eval-Key': EVAL_KEY, ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })

  const seq = { n: 0 }
  const reading = async (over: Partial<ReadingPost> = {}) => {
    seq.n += 1
    const body: ReadingPost = {
      v: 1,
      sessionId: '9f3c2a1b',
      seq: seq.n,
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
    }
    const res = await app.request(API_ROUTES.readings, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Device-Key': DEVICE_KEY },
      body: JSON.stringify(body),
    })
    expect(res.status).toBe(200)
    // Let the push dispatch (never awaited by the route) finish.
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const overheat = { faultMask: 1, faultAgesMs: [2000], tempC: 55 }
  const subscribe = (name: string, ua: string) =>
    app.request(API_ROUTES.pushSubscribe, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': ua },
      body: JSON.stringify({
        endpoint: endpoint(name),
        keys: { p256dh: 'p', auth: 'a' },
        locale: 'en',
      }),
    })
  const receipt = (faultId: number, event: 'started' | 'cleared', name: string) =>
    app.request(API_ROUTES.pushReceipts, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faultId, event, endpoint: endpoint(name) }),
    })
  const startTrial = (over: Record<string, unknown> = {}) =>
    call('POST', API_ROUTES.evalRuns, {
      kind: 'trial',
      expectedType: 'overheat',
      demo: false,
      method: 'hair dryer on the LM35',
      ...over,
    })
  const openSession = async () => {
    await reading()
    const res = await call('POST', API_ROUTES.evalSessions, { label: 'desk 1' })
    expect(res.status).toBe(201)
    return (await bodyOf(res)).id as number
  }
  return {
    app,
    state,
    evalState: evalMemory.state,
    clock,
    call,
    json: bodyOf,
    reading,
    overheat,
    subscribe,
    receipt,
    startTrial,
    openSession,
  }
}

describe('eval key (AC-1)', () => {
  it('answers 404 on every eval route when EVAL_KEY is unset', async () => {
    const { call } = setup({ evalKey: null })
    for (const [method, path] of [
      ['GET', API_ROUTES.evalState],
      ['POST', API_ROUTES.evalSessions],
      ['GET', API_ROUTES.evalReport],
      ['POST', API_ROUTES.evalRunEnd(1)],
    ] as const) {
      expect((await call(method, path, method === 'GET' ? undefined : {})).status).toBe(404)
    }
  })
  it('answers 401 on a missing or wrong key', async () => {
    const { app, call } = setup()
    expect((await app.request(API_ROUTES.evalState)).status).toBe(401)
    expect(
      (await call('GET', API_ROUTES.evalState, undefined, { 'X-Eval-Key': 'nope' })).status,
    ).toBe(401)
    expect((await call('GET', API_ROUTES.evalState)).status).toBe(200)
  })
  it('exposes bootedAt on health', async () => {
    const { app } = setup()
    const body = (await (await app.request(API_ROUTES.health)).json()) as { bootedAt: string }
    expect(body.bootedAt).toBe('2026-12-05T09:00:00.000Z')
  })
})

describe('sessions (AC-2)', () => {
  it('opens one session with the limits and offline window, refuses a second', async () => {
    const { call, json, openSession } = setup()
    const id = await openSession()
    const state = await json(await call('GET', API_ROUTES.evalState))
    expect(state.session).toMatchObject({ id, limits: LIMITS, offlineAfterS: 30, endedAt: null })
    const second = await call('POST', API_ROUTES.evalSessions, { label: 'again' })
    expect(second.status).toBe(409)
    expect(await json(second)).toMatchObject({ error: 'conflict', reason: 'session_open' })
  })
  it('refuses to end with a run open; excluding needs a reason and a closed session', async () => {
    const { call, json, openSession, startTrial } = setup()
    const id = await openSession()
    const run = await json(await startTrial())
    const runId = (run.run as { id: number }).id
    expect(await json(await call('POST', API_ROUTES.evalSessionEnd(id)))).toMatchObject({
      reason: 'run_open',
    })
    expect(
      (await call('POST', API_ROUTES.evalSessionExclude(id), { excluded: true, reason: 'x' }))
        .status,
    ).toBe(409)
    await call('POST', API_ROUTES.evalRunEnd(runId))
    expect((await call('POST', API_ROUTES.evalSessionEnd(id))).status).toBe(200)
    expect((await call('POST', API_ROUTES.evalSessionExclude(id), { excluded: true })).status).toBe(
      422,
    )
    const excluded = await json(
      await call('POST', API_ROUTES.evalSessionExclude(id), {
        excluded: true,
        reason: 'bad light',
      }),
    )
    expect(excluded).toMatchObject({ excluded: true, excludeReason: 'bad light' })
    const cleared = await json(
      await call('POST', API_ROUTES.evalSessionExclude(id), { excluded: false }),
    )
    expect(cleared).toMatchObject({ excluded: false, excludeReason: null })
    const list = (await json(await call('GET', API_ROUTES.evalSessions))) as unknown as unknown[]
    expect(list).toHaveLength(1)
  })
})

describe('run start guards (AC-3, AC-4)', () => {
  it('needs a session and refuses a second open run', async () => {
    const { json, startTrial, openSession } = setup()
    expect(await json(await startTrial())).toMatchObject({ reason: 'no_session' })
    await openSession()
    expect((await startTrial()).status).toBe(201)
    expect(await json(await startTrial())).toMatchObject({ reason: 'run_open' })
  })
  it('sets the windows per type', async () => {
    const { json, startTrial, openSession, call } = setup()
    await openSession()
    const offline = ScoredRunDtoSchema.parse(
      await json(await startTrial({ expectedType: 'offline', method: 'ESP32 unplugged' })),
    )
    expect(offline.run).toMatchObject({ windowS: 90, clearWindowS: 120 })
    await call('POST', API_ROUTES.evalRunEnd(offline.run.id))
    const shading = ScoredRunDtoSchema.parse(
      await json(await startTrial({ expectedType: 'shading' })),
    )
    expect(shading.run).toMatchObject({ windowS: 60, clearWindowS: 60 })
  })
  it('refuses a demo offline trial and a demo cycle that does not start at overheat (422)', async () => {
    const { startTrial, openSession } = setup()
    await openSession()
    expect((await startTrial({ expectedType: 'offline', demo: true })).status).toBe(422)
    expect((await startTrial({ expectedType: 'shading', demo: true })).status).toBe(422)
  })
  it('refuses while a fault is open, demo is on, in the dark for demo, or the limits changed', async () => {
    const { json, startTrial, openSession, reading, overheat } = setup()
    await openSession()
    await reading(overheat)
    const open = await json(await startTrial())
    expect(open).toMatchObject({ reason: 'fault_open' })
    expect(open.faultIds).toHaveLength(1)
    await reading({ flags: 2 })
    expect(await json(await startTrial())).toMatchObject({ reason: 'demo_on' })
    await reading({ flags: 1 })
    expect(await json(await startTrial({ demo: true }))).toMatchObject({ reason: 'dark' })
    // Night never blocks a real trial.
    expect((await startTrial()).status).toBe(201)
  })
  it('refuses when the board limits differ from the session snapshot', async () => {
    const { json, startTrial, openSession, reading } = setup()
    await openSession()
    await reading({ limits: { ...LIMITS, ot: 60 } })
    expect(await json(await startTrial())).toMatchObject({ reason: 'limits_changed' })
  })
})

describe('demo cycle chain (AC-5)', () => {
  it('chains the next step at one mark, passes the clean start on the previous fault, refuses a broken chain', async () => {
    const { json, startTrial, openSession, reading, clock, call } = setup()
    await openSession()
    const demo = { demo: true, method: 'demo button' }
    const first = ScoredRunDtoSchema.parse(await json(await startTrial(demo)))
    clock.advance(3000)
    await reading({ flags: 2, faultMask: 1, faultAgesMs: [2000], tempC: 31 })
    clock.advance(12_000)
    // Wrong next step: 422.
    expect(
      (await startTrial({ ...demo, expectedType: 'panel_cut', chainFrom: first.run.id })).status,
    ).toBe(422)
    const second = ScoredRunDtoSchema.parse(
      await json(await startTrial({ ...demo, expectedType: 'shading', chainFrom: first.run.id })),
    )
    const previous = ScoredRunDtoSchema.parse(
      await json(await call('GET', API_ROUTES.evalRun(first.run.id))),
    )
    expect(previous.run.endedAt).toBe(second.run.startedAt)
    expect(previous.run.restoredAt).toBe(second.run.startedAt)
    expect(previous.outcome).toBe('detected')
    // Shading never appears: chaining from a step with no match is broken.
    clock.advance(12_000)
    const broken = await startTrial({
      ...demo,
      expectedType: 'low_output',
      chainFrom: second.run.id,
    })
    expect(await json(broken)).toMatchObject({ reason: 'chain_broken' })
  })
})

describe('restore, end and invalidate (AC-3)', () => {
  it('follows the run states', async () => {
    const { json, call, startTrial, openSession } = setup()
    await openSession()
    const run = ScoredRunDtoSchema.parse(await json(await startTrial()))
    expect(
      (await call('POST', API_ROUTES.evalRunInvalidate(run.run.id), { reason: 'x' })).status,
    ).toBe(409)
    expect((await call('POST', API_ROUTES.evalRunRestore(run.run.id))).status).toBe(200)
    expect((await call('POST', API_ROUTES.evalRunRestore(run.run.id))).status).toBe(422)
    const ended = ScoredRunDtoSchema.parse(
      await json(await call('POST', API_ROUTES.evalRunEnd(run.run.id), { aborted: true })),
    )
    expect(ended.outcome).toBe('aborted')
    expect(await json(await call('POST', API_ROUTES.evalRunEnd(run.run.id)))).toMatchObject({
      reason: 'run_not_open',
    })
    expect((await call('POST', API_ROUTES.evalRunRestore(run.run.id))).status).toBe(409)
    expect((await call('POST', API_ROUTES.evalRunInvalidate(run.run.id), {})).status).toBe(422)
    const invalid = ScoredRunDtoSchema.parse(
      await json(
        await call('POST', API_ROUTES.evalRunInvalidate(run.run.id), {
          reason: 'bumped the table',
        }),
      ),
    )
    expect(invalid).toMatchObject({
      outcome: 'invalid',
      run: { invalidReason: 'bumped the table' },
    })
    const valid = ScoredRunDtoSchema.parse(
      await json(await call('POST', API_ROUTES.evalRunInvalidate(run.run.id), { valid: true })),
    )
    expect(valid.outcome).toBe('aborted')
    expect((await call('GET', API_ROUTES.evalRun(999))).status).toBe(404)
  })
})

describe('receipts (AC-9, AC-10)', () => {
  it('sets the platform from the User-Agent', async () => {
    const { subscribe, state } = setup()
    await subscribe('ios1', IOS_UA)
    await subscribe('droid', ANDROID_UA)
    await subscribe('desk', 'Mozilla/5.0 (Windows NT 10.0)')
    expect(state.subscriptions.map((s) => s.platform).toSorted()).toEqual([
      'android',
      'ios',
      'other',
    ])
  })
  it('answers 204 and writes nothing with no session, an unknown fault or endpoint, or a repeat', async () => {
    const { subscribe, receipt, reading, overheat, openSession, state, evalState } = setup()
    await subscribe('ios1', IOS_UA)
    await reading(overheat)
    const faultId = state.faults[0]?.id ?? 0
    expect((await receipt(faultId, 'started', 'ios1')).status).toBe(204)
    expect(evalState.receipts).toHaveLength(0)
    await openSession()
    expect((await receipt(9999, 'started', 'ios1')).status).toBe(204)
    expect((await receipt(faultId, 'started', 'nobody')).status).toBe(204)
    expect(evalState.receipts).toHaveLength(0)
    expect((await receipt(faultId, 'started', 'ios1')).status).toBe(204)
    expect((await receipt(faultId, 'started', 'ios1')).status).toBe(204)
    expect(evalState.receipts).toHaveLength(1)
    expect(evalState.receipts[0]?.platform).toBe('ios')
  })
  it('answers 422 for an invalid body', async () => {
    const { app } = setup()
    const res = await app.request(API_ROUTES.pushReceipts, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ faultId: 'x', event: 'started' }),
    })
    expect(res.status).toBe(422)
  })
})

describe('one overheat trial end to end (AC-3, AC-6, AC-7, AC-11, AC-13)', () => {
  it('scores detected and cleared with every stage filled, and the report counts it', async () => {
    const t = setup()
    await t.subscribe('ios1', IOS_UA)
    await t.subscribe('droid', ANDROID_UA)
    const sessionId = await t.openSession()
    const started = ScoredRunDtoSchema.parse(await t.json(await t.startTrial()))
    expect(started.outcome).toBe('pending')

    t.clock.advance(40_000)
    await t.reading(t.overheat)
    const faultId = t.state.faults.at(-1)?.id ?? 0
    t.clock.advance(1500)
    await t.receipt(faultId, 'started', 'ios1')
    t.clock.advance(500)
    await t.receipt(faultId, 'started', 'droid')

    t.clock.advance(20_000)
    await t.call('POST', API_ROUTES.evalRunRestore(started.run.id))
    t.clock.advance(30_000)
    await t.reading()
    t.clock.advance(1000)
    await t.receipt(faultId, 'cleared', 'ios1')
    t.clock.advance(60_000)
    const ended: ScoredRunDto = ScoredRunDtoSchema.parse(
      await t.json(await t.call('POST', API_ROUTES.evalRunEnd(started.run.id))),
    )

    expect(ended).toMatchObject({
      outcome: 'detected',
      clearing: 'cleared',
      clearMs: 30_000,
      stimulusToDetectionMs: 38_000,
      uploadMs: 2000,
    })
    const ios = ended.phones.find((p) => p.platform === 'ios')
    expect(ios).toMatchObject({
      alertMs: 3500,
      backToNormalMs: 1000,
      started: { serverToPushMs: 0, deliveryMs: 1500, retried: false },
    })
    expect(ended.phones.find((p) => p.platform === 'android')?.alertMs).toBe(4000)

    await t.call('POST', API_ROUTES.evalSessionEnd(sessionId))
    const report = EvalReportDtoSchema.parse(
      await t.json(await t.call('GET', API_ROUTES.evalReport)),
    )
    expect(report.detection.find((r) => r.type === 'overheat' && !r.demo)).toMatchObject({
      trials: 1,
      detected: 1,
    })
    expect(report.progress.find((r) => r.type === 'overheat' && !r.demo)).toMatchObject({
      done: 1,
      target: 10,
    })
    expect(report.platforms.find((p) => p.platform === 'ios')).toMatchObject({
      acceptedSends: 2,
      receipts: 2,
      coverage: 1,
    })
    expect(report.receipts).toHaveLength(3)
  })

  it('leaves a session with an open run out of the default report', async () => {
    const t = setup()
    await t.openSession()
    await t.startTrial()
    const report = EvalReportDtoSchema.parse(
      await t.json(await t.call('GET', API_ROUTES.evalReport)),
    )
    expect(report.sessions).toEqual([])
    expect((await t.call('GET', `${API_ROUTES.evalReport}?session=abc`)).status).toBe(422)
  })
})
