import { describe, expect, it } from 'vitest'
import { createMemoryStore } from '../readings/memory-store.ts'
import { recordingPush, silentLog } from '../testing.ts'
import { bootPush, BOOT_PUSH_WINDOW_MS } from './boot-push.ts'

const BOOT = new Date('2026-12-03T10:10:00.000Z')
const minutesBefore = (min: number) => new Date(BOOT.getTime() - min * 60_000)

/** Posts one reading; `faultMask: 1` opens (or keeps) the overheat, `0` clears it. */
const post = (
  store: ReturnType<typeof createMemoryStore>['store'],
  seq: number,
  faultMask: number,
  at: Date,
) =>
  store.ingestReading({
    post: {
      v: 1,
      sessionId: 'aaaaaaaa',
      seq,
      flags: 0,
      faultMask,
      faultAgesMs: faultMask === 0 ? [] : [2000],
      voltageV: 12,
      currentA: 1,
      tempC: faultMask === 0 ? 30 : 51,
      lightPct: 80,
      dustPct: 10,
      raw: { voltage: 1, current: 1, temp: 1, light: 1, dust: 1 },
    },
    receivedAt: at,
  })

const run = async (store: ReturnType<typeof createMemoryStore>['store']) => {
  const push = recordingPush()
  await bootPush({ store, push, now: () => BOOT, log: silentLog })
  return push.events
}

describe('bootPush (AC-8)', () => {
  it('uses a 5 minute window', () => {
    expect(BOOT_PUSH_WINDOW_MS).toBe(5 * 60_000)
  })

  it('pushes "started" for a fault opened 2 minutes ago with no accepted push', async () => {
    const { store, state } = createMemoryStore()
    await post(store, 1, 1, minutesBefore(2))

    const events = await run(store)

    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ kind: 'started', fault: { id: state.faults[0]?.id } })
  })

  it('skips a fault opened before the window', async () => {
    const { store } = createMemoryStore()
    await post(store, 1, 1, minutesBefore(6))

    expect(await run(store)).toEqual([])
  })

  it('skips a fault that has already cleared', async () => {
    const { store } = createMemoryStore()
    await post(store, 1, 1, minutesBefore(3))
    await post(store, 2, 0, minutesBefore(1))

    expect(await run(store)).toEqual([])
  })

  it('skips a fault whose push was already accepted', async () => {
    const { store, state } = createMemoryStore()
    await post(store, 1, 1, minutesBefore(2))
    await store.markPushSent(state.faults[0]?.id ?? 0, minutesBefore(2))

    expect(await run(store)).toEqual([])
  })

  it('logs and never throws when the store fails', async () => {
    const errors: string[] = []
    const broken = { faultsAwaitingPush: () => Promise.reject(new Error('neon waking')) }

    await expect(
      bootPush({
        store: broken,
        push: recordingPush(),
        now: () => BOOT,
        log: { ...silentLog, error: (msg) => void errors.push(msg) },
      }),
    ).resolves.toBeUndefined()
    expect(errors).toEqual(['boot push failed'])
  })
})
