import type { FaultDto } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { createMemoryStore } from '../readings/memory-store.ts'
import { manualClock, silentLog } from '../testing.ts'
import { createPushDispatcher, PUSH_RETRY_DELAY_MS } from './dispatch.ts'
import type { PushSender, SendOutcome, Subscription } from './types.ts'

const fault: FaultDto = {
  id: 1,
  type: 'overheat',
  demo: false,
  severity: 'critical',
  metricUnit: '°C',
  triggerValue: 51,
  limitValue: 50,
  worstValue: 51,
  detectedAt: '2026-12-03T10:00:00.000Z',
  openedAt: '2026-12-03T10:00:02.000Z',
  pushSentAt: null,
  clearedAt: null,
}

const endpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`

/** A memory store seeded with one open fault (id 1) and the given subscribers. */
const setup = async (names: readonly string[]) => {
  const { store, state } = createMemoryStore()
  await store.ingestReading({
    post: {
      v: 1,
      sessionId: 'aaaaaaaa',
      seq: 1,
      flags: 0,
      faultMask: 1,
      faultAgesMs: [2000],
      voltageV: 12,
      currentA: 1,
      tempC: 51,
      lightPct: 80,
      dustPct: 10,
      raw: { voltage: 1, current: 1, temp: 1, light: 1, dust: 1 },
    },
    receivedAt: new Date(fault.openedAt),
  })
  const faultId = state.faults[0]?.id ?? 0
  for (const name of names) {
    await store.upsertSubscription(
      { endpoint: endpoint(name), keys: { p256dh: 'k', auth: 'a' }, locale: 'en' },
      new Date(),
      name.startsWith('ios') ? 'ios' : 'android',
    )
  }
  return { store, state, faultId }
}

/** A sender that answers from a script per subscriber and records every call. */
const scriptedSender = (script: Readonly<Record<string, readonly SendOutcome[]>>) => {
  const calls: { readonly name: string; readonly payload: string }[] = []
  const send: PushSender = async (sub: Subscription, payload) => {
    const name = sub.endpoint.split('/').at(-1) ?? ''
    const seen = calls.filter((c) => c.name === name).length
    calls.push({ name, payload })
    const outcome = script[name]?.[seen] ?? 'accepted'
    const statusCode = { accepted: 201, gone: 410, failed: 503 }[outcome]
    return { outcome, statusCode }
  }
  return { send, calls }
}

const manualTimers = () => {
  const pending: { readonly run: () => void; readonly ms: number }[] = []
  return {
    schedule: (run: () => void, ms: number) => void pending.push({ run, ms }),
    pending,
    runAll: async () => {
      pending.splice(0).forEach(({ run }) => run())
      await new Promise((resolve) => setTimeout(resolve, 0))
    },
  }
}

describe('push dispatcher (AC-7)', () => {
  it('sends one started push to every subscriber and sets push_sent_at once', async () => {
    const { store, state, faultId } = await setup(['a', 'b'])
    const clock = manualClock('2026-12-03T10:00:03.000Z')
    const { send, calls } = scriptedSender({})
    const push = createPushDispatcher({ store, send, now: clock.now, log: silentLog })

    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])

    expect(calls.map((c) => c.name).toSorted()).toEqual(['a', 'b'])
    expect(JSON.parse(calls[0]?.payload ?? '{}')).toMatchObject({
      tag: 'overheat',
      url: `/faults/${faultId}`,
    })
    expect(state.faults[0]?.pushSentAt).toEqual(clock.now())
  })

  it('sends nothing for no events', async () => {
    const { store } = await setup(['a'])
    const { send, calls } = scriptedSender({})
    await createPushDispatcher({ store, send, now: () => new Date(), log: silentLog }).dispatch([])
    expect(calls).toEqual([])
  })

  it('deletes a subscription the push service answers 404 or 410 for', async () => {
    const { store, state, faultId } = await setup(['a', 'gone1', 'gone2'])
    const { send } = scriptedSender({ gone1: ['gone'], gone2: ['gone'] })
    const timers = manualTimers()
    const push = createPushDispatcher({
      store,
      send,
      now: () => new Date(),
      log: silentLog,
      schedule: timers.schedule,
    })

    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])

    expect(state.subscriptions.map((s) => s.endpoint)).toEqual([endpoint('a')])
    expect(timers.pending).toEqual([])
  })

  it('retries a failed send once after 5 s, for the failed subscriber only', async () => {
    const { store, state, faultId } = await setup(['ok', 'flaky'])
    const { send, calls } = scriptedSender({ ok: ['accepted'], flaky: ['failed', 'accepted'] })
    const timers = manualTimers()
    const push = createPushDispatcher({
      store,
      send,
      now: () => new Date(),
      log: silentLog,
      schedule: timers.schedule,
    })

    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])
    expect(timers.pending.map((p) => p.ms)).toEqual([PUSH_RETRY_DELAY_MS])

    await timers.runAll()
    expect(calls.map((c) => c.name).toSorted()).toEqual(['flaky', 'flaky', 'ok'])
    expect(calls.at(-1)?.name).toBe('flaky')
    expect(state.subscriptions).toHaveLength(2)
  })

  it('sets push_sent_at on the retry when the first round got no 2xx', async () => {
    const { store, state, faultId } = await setup(['flaky'])
    const { send } = scriptedSender({ flaky: ['failed', 'accepted'] })
    const timers = manualTimers()
    const push = createPushDispatcher({
      store,
      send,
      now: () => new Date('2026-12-03T10:00:08.000Z'),
      log: silentLog,
      schedule: timers.schedule,
    })

    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])
    expect(state.faults[0]?.pushSentAt).toBeNull()
    await timers.runAll()
    expect(state.faults[0]?.pushSentAt).toEqual(new Date('2026-12-03T10:00:08.000Z'))
  })

  it('skips a started retry when the fault cleared in the meantime', async () => {
    const { store, state, faultId } = await setup(['flaky'])
    const { send, calls } = scriptedSender({ flaky: ['failed', 'accepted'] })
    const timers = manualTimers()
    const push = createPushDispatcher({
      store,
      send,
      now: () => new Date(),
      log: silentLog,
      schedule: timers.schedule,
    })

    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])
    state.faults = state.faults.map((row) => ({ ...row, clearedAt: new Date() }))
    await timers.runAll()

    expect(calls).toHaveLength(1)
  })

  it('always sends the cleared push, even when the started one never got through', async () => {
    const { store, faultId } = await setup(['a'])
    const { send, calls } = scriptedSender({})
    const push = createPushDispatcher({ store, send, now: () => new Date(), log: silentLog })

    await push.dispatch([
      {
        kind: 'cleared',
        fault: { ...fault, id: faultId, clearedAt: '2026-12-03T10:01:00.000Z' },
      },
    ])

    expect(JSON.parse(calls[0]?.payload ?? '{}')).toMatchObject({ title: 'Overheating cleared' })
  })

  it('does not resend an accepted push when setting push_sent_at fails', async () => {
    const { store, faultId } = await setup(['a'])
    const broken = { ...store, markPushSent: () => Promise.reject(new Error('neon waking')) }
    const { send, calls } = scriptedSender({})
    const timers = manualTimers()
    const push = createPushDispatcher({
      store: broken,
      send,
      now: () => new Date(),
      log: silentLog,
      schedule: timers.schedule,
    })

    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])
    await timers.runAll()

    expect(calls).toHaveLength(1)
    expect(timers.pending).toEqual([])
  })

  it('sets push_sent_at on a later accepted send when the first write failed', async () => {
    const { store, state, faultId } = await setup(['a', 'b'])
    const tries = { count: 0 }
    const flaky = {
      ...store,
      markPushSent: (id: number, at: Date) =>
        tries.count++ === 0 ? Promise.reject(new Error('neon waking')) : store.markPushSent(id, at),
    }
    const { send } = scriptedSender({})
    const at = new Date('2026-12-03T10:00:03.000Z')
    const push = createPushDispatcher({ store: flaky, send, now: () => at, log: silentLog })

    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])

    expect(state.faults[0]?.pushSentAt).toEqual(at)
  })

  it('does not retry a gone subscriber when deleting it fails', async () => {
    const { store, faultId } = await setup(['gone1'])
    const broken = { ...store, deleteSubscription: () => Promise.reject(new Error('db down')) }
    const { send, calls } = scriptedSender({ gone1: ['gone', 'gone'] })
    const timers = manualTimers()
    const push = createPushDispatcher({
      store: broken,
      send,
      now: () => new Date(),
      log: silentLog,
      schedule: timers.schedule,
    })

    await push.dispatch([{ kind: 'cleared', fault: { ...fault, id: faultId } }])

    expect(calls).toHaveLength(1)
    expect(timers.pending).toEqual([])
  })

  it('never throws, even when the store fails', async () => {
    const { store } = await setup([])
    const broken = { ...store, listSubscriptions: () => Promise.reject(new Error('db down')) }
    const { send } = scriptedSender({})
    const push = createPushDispatcher({
      store: broken,
      send,
      now: () => new Date(),
      log: silentLog,
    })
    await expect(push.dispatch([{ kind: 'started', fault }])).resolves.toBeUndefined()
  })
})

describe('push_sends records (spec 0012, AC-9)', () => {
  it('writes one row per attempt with platform, attempt, status and sent_at', async () => {
    const { store, state, faultId } = await setup(['ios1', 'flaky'])
    const { send } = scriptedSender({ ios1: ['accepted'], flaky: ['failed', 'accepted'] })
    const timers = manualTimers()
    const clock = manualClock('2026-12-03T10:00:03.000Z')
    const push = createPushDispatcher({
      store,
      send,
      now: clock.now,
      log: silentLog,
      schedule: timers.schedule,
    })
    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])
    clock.advance(5000)
    await timers.runAll()
    const flakyId = state.subscriptions.find((s) => s.endpoint === endpoint('flaky'))?.id
    expect(
      state.pushSends
        .map(({ platform, event, attempt, statusCode, accepted, sentAt, subscriptionId }) => ({
          platform,
          event,
          attempt,
          statusCode,
          accepted,
          sentAt: sentAt.toISOString(),
          flaky: subscriptionId === flakyId,
        }))
        .toSorted((x, y) => x.attempt - y.attempt || Number(x.flaky) - Number(y.flaky)),
    ).toEqual([
      {
        platform: 'ios',
        event: 'started',
        attempt: 1,
        statusCode: 201,
        accepted: true,
        sentAt: '2026-12-03T10:00:03.000Z',
        flaky: false,
      },
      {
        platform: 'android',
        event: 'started',
        attempt: 1,
        statusCode: 503,
        accepted: false,
        sentAt: '2026-12-03T10:00:03.000Z',
        flaky: true,
      },
      {
        platform: 'android',
        event: 'started',
        attempt: 2,
        statusCode: 201,
        accepted: true,
        sentAt: '2026-12-03T10:00:08.000Z',
        flaky: true,
      },
    ])
  })

  it('records a gone send before deleting the subscription, which then leaves it null', async () => {
    const { store, state, faultId } = await setup(['gone1'])
    const { send } = scriptedSender({ gone1: ['gone'] })
    const push = createPushDispatcher({ store, send, now: () => new Date(), log: silentLog })
    await push.dispatch([{ kind: 'cleared', fault: { ...fault, id: faultId } }])
    expect(state.pushSends).toHaveLength(1)
    expect(state.pushSends[0]).toMatchObject({
      event: 'cleared',
      statusCode: 410,
      subscriptionId: null,
    })
  })

  it('still sends when writing the record fails', async () => {
    const { store, faultId } = await setup(['a'])
    const broken = { ...store, recordPushSend: () => Promise.reject(new Error('db down')) }
    const { send, calls } = scriptedSender({})
    const push = createPushDispatcher({
      store: broken,
      send,
      now: () => new Date(),
      log: silentLog,
    })
    await push.dispatch([{ kind: 'started', fault: { ...fault, id: faultId } }])
    expect(calls).toHaveLength(1)
  })
})
