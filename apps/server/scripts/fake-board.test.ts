// Fake board scenarios (spec 0008, AC-12; spec 0009, AC-11): every frame is a valid body, each
// story follows its timeline, and played through the real app each one opens
// and clears the expected faults with their pushes.
import { API_ROUTES, ReadingPostSchema, toReadingPost } from '@solar/shared'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { createLiveHub } from '../src/live/hub.ts'
import { pushText } from '../src/push/text.ts'
import { createMemoryStore } from '../src/readings/memory-store.ts'
import { createMemoryEvalStore } from '../src/eval/memory-store.ts'
import {
  manualClock,
  recordingPush,
  silentLog,
  TEST_ADMIN_KEY,
  freshSettings,
} from '../src/testing.ts'
import {
  LIMITS,
  SCENARIO_NAMES,
  faultBit,
  readingLine,
  scenarioArg,
  scenarioFrames,
  shouldPost,
  toLine,
  type Frame,
  type ScenarioName,
} from './fake-board.ts'

const OVERHEAT = faultBit('overheat')
const LOW = faultBit('low_output')
const CUT = faultBit('panel_cut')
const SHADING = faultBit('shading')
const DARK = 1
const DEMO = 2
const BRIGHT_PCT = 60

const bitCount = (mask: number): number =>
  [0, 1, 2, 3].filter((bit) => (mask & (1 << bit)) !== 0).length

/** Consecutive frames with the same bits, as [seconds, mask, flags, silent]. */
const runs = (frames: readonly Frame[]): readonly (readonly [number, number, number, boolean])[] =>
  frames.reduce<(readonly [number, number, number, boolean])[]>((acc, f) => {
    const last = acc.at(-1)
    if (last !== undefined && last[1] === f.mask && last[2] === f.flags && last[3] === f.silent) {
      return [...acc.slice(0, -1), [last[0] + 1, last[1], last[2], last[3]]]
    }
    return [...acc, [1, f.mask, f.flags, f.silent]]
  }, [])

const body = (seq: number, frame: Frame) =>
  toReadingPost(toLine(readingLine(seq, frame)), 'abcd1234', 0, LIMITS)

describe('every scenario frame', () => {
  it.each(SCENARIO_NAMES)('%s: each frame is a valid body with one age per set bit', (name) => {
    for (const [i, frame] of scenarioFrames(name).entries()) {
      const post = body(i + 1, frame)
      expect(ReadingPostSchema.safeParse(post).success).toBe(true)
      expect(post.faultMask).toBe(frame.mask)
      expect(post.flags).toBe(frame.flags)
      expect(frame.agesMs).toHaveLength(bitCount(frame.mask))
    }
  })

  it.each(SCENARIO_NAMES.filter((name) => name !== 'overheat'))(
    '%s: each age counts from the first frame its bit was set',
    (name) => {
      const frames = scenarioFrames(name)
      for (const [i, frame] of frames.entries()) {
        const setBits = [0, 1, 2, 3].filter((bit) => (frame.mask & (1 << bit)) !== 0)
        setBits.forEach((bit, slot) => {
          // Walk back to the first frame of this unbroken run of the bit.
          const runLength = frames
            .slice(0, i + 1)
            .toReversed()
            .findIndex((f) => (f.mask & (1 << bit)) === 0)
          const secondsSet = (runLength === -1 ? i + 1 : runLength) - 1
          expect(frame.agesMs[slot]).toBe(secondsSet * 1000)
        })
      }
    },
  )

  it.each(SCENARIO_NAMES)('%s: the values match each bit when it opens', (name) => {
    const { ot = 0, pc = 0, lo = 0, sh = 0, dk = 0 } = LIMITS
    const frames = scenarioFrames(name)
    const broken = frames.flatMap((frame, i) => {
      // A demo bit is not evidence: its values are the real, normal ones (spec 0009).
      if ((frame.flags & DEMO) !== 0) return []
      const opened = frame.mask & ~(frames[i - 1]?.mask ?? 0)
      const watts = frame.voltageV * frame.currentA
      const bright = frame.lightPct >= BRIGHT_PCT
      const checks: readonly (readonly [number, boolean])[] = [
        [SHADING, frame.lightPct > dk && frame.lightPct <= sh],
        [CUT, bright && frame.voltageV <= pc],
        [LOW, bright && frame.voltageV > pc && watts <= lo],
        [OVERHEAT, frame.tempC >= ot],
      ]
      return checks
        .filter(([bit, holds]) => (opened & bit) !== 0 && !holds)
        .map(([bit]) => `s${i} bit ${bit}`)
    })
    expect(broken).toEqual([])
  })
})

describe('scenario timelines (spec 0008, "Fake board")', () => {
  it.each<[ScenarioName, readonly (readonly [number, number, number, boolean])[]]>([
    [
      'shading',
      [
        [17, 0, 0, false],
        [18, SHADING, 0, false],
        [10, 0, 0, false],
      ],
    ],
    [
      'night',
      [
        [12, 0, 0, false],
        [20, 0, DARK, false],
        [8, 0, 0, false],
      ],
    ],
    [
      'low',
      [
        [17, 0, 0, false],
        [18, LOW, 0, false],
        [10, 0, 0, false],
      ],
    ],
    [
      'cut',
      [
        [17, 0, 0, false],
        [18, CUT, 0, false],
        [10, 0, 0, false],
      ],
    ],
    [
      'mixed',
      [
        [12, 0, 0, false],
        [18, OVERHEAT | SHADING, 0, false],
        [17, 0, 0, false],
        [15, LOW, 0, false],
        [13, CUT, 0, false],
        [10, 0, 0, false],
      ],
    ],
    [
      'offline',
      [
        [15, 0, 0, false],
        [40, 0, 0, true],
        [15, 0, 0, false],
      ],
    ],
    [
      'demo',
      [
        [10, 0, 0, false],
        [15, OVERHEAT, DEMO, false],
        [15, SHADING, DEMO, false],
        [15, LOW, DEMO, false],
        [15, CUT, DEMO, false],
        [10, 0, 0, false],
      ],
    ],
  ])('%s follows its story', (name, expected) => {
    expect(runs(scenarioFrames(name))).toEqual(expected)
  })

  it('overheat (the default) is the spec 0005 story, unchanged', () => {
    const frames = scenarioFrames('overheat')
    expect(frames).toHaveLength(86)
    expect(runs(frames).map(([seconds, mask]) => [seconds, mask])).toEqual([
      [35, 0],
      [38, OVERHEAT],
      [13, 0],
    ])
    expect(frames[35]?.agesMs).toEqual([2000])
  })

  it('demo carries one bit at a time, always with the demo flag, on normal values', () => {
    const frames = scenarioFrames('demo')
    expect(frames).toHaveLength(80)
    for (const frame of frames) {
      expect(bitCount(frame.mask)).toBeLessThanOrEqual(1)
      expect(frame.flags).toBe(frame.mask === 0 ? 0 : DEMO)
      expect([frame.tempC, frame.voltageV, frame.currentA, frame.lightPct]).toEqual([
        31, 12.41, 0.832, 80,
      ])
    }
    expect(frames[10]?.agesMs).toEqual([0])
    expect(frames[24]?.agesMs).toEqual([14_000])
    expect(frames[25]?.agesMs).toEqual([0])
  })

  it('night never sets a fault bit', () => {
    expect(scenarioFrames('night').every((frame) => frame.mask === 0)).toBe(true)
  })
})

describe('posting rule', () => {
  it('posts every 5 s and right away when the mask or flags change', () => {
    const frames = scenarioFrames('shading')
    const posted = frames.map((_, s) => s).filter((s) => shouldPost(frames, s))
    expect(posted).toEqual([0, 5, 10, 15, 17, 20, 25, 30, 35, 40])
  })

  it('posts nothing while unplugged and right away when back', () => {
    const frames = scenarioFrames('offline')
    const posted = frames.map((_, s) => s).filter((s) => shouldPost(frames, s))
    expect(posted.filter((s) => s >= 15 && s < 55)).toEqual([])
    expect(posted).toContain(55)
  })

  it('demo posts right away on each step change', () => {
    const frames = scenarioFrames('demo')
    const posted = frames.map((_, s) => s).filter((s) => shouldPost(frames, s))
    for (const change of [10, 25, 40, 55, 70]) expect(posted).toContain(change)
  })
})

describe('command line', () => {
  it('reads --scenario in both forms and defaults to overheat', () => {
    expect(scenarioArg([])).toBe('overheat')
    expect(scenarioArg(['--scenario', 'cut'])).toBe('cut')
    expect(scenarioArg(['--loop', '--scenario=night'])).toBe('night')
    expect(scenarioArg(['--scenario', 'demo'])).toBe('demo')
  })
})

describe('played through the app', () => {
  const DEVICE_KEY = 'test-device-key-0123456789abcdef-xyz'
  const START = '2026-12-04T10:00:00.000Z'

  const play = async (name: ScenarioName, key = DEVICE_KEY) => {
    const { store, state } = createMemoryStore()
    const push = recordingPush()
    const clock = manualClock(START)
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
    })
    const bootAt = new Date(new Date(START).getTime() - 60_000)
    const statuses: number[] = []
    const frames = scenarioFrames(name)
    for (const [second, frame] of frames.entries()) {
      if (shouldPost(frames, second)) {
        const res = await app.request(API_ROUTES.readings, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Device-Key': key },
          body: JSON.stringify(body(second + 1, frame)),
        })
        statuses.push(res.status)
      }
      if (second % 5 === 0) await store.tickOffline({ now: clock.now(), bootAt, offlineAfterS: 30 })
      clock.advance(1000)
    }
    const pushes = push.events.map((event) => `${event.kind} ${event.fault.type}`)
    const faults = state.faults.map(
      (row) => `${row.type} ${row.clearedAt === null ? 'open' : 'cleared'}`,
    )
    return { statuses, pushes, faults, events: push.events, rows: state.faults }
  }

  it.each<[ScenarioName, readonly string[], readonly string[]]>([
    ['shading', ['started shading', 'cleared shading'], ['shading cleared']],
    ['low', ['started low_output', 'cleared low_output'], ['low_output cleared']],
    ['cut', ['started panel_cut', 'cleared panel_cut'], ['panel_cut cleared']],
    ['night', [], []],
    [
      'mixed',
      [
        'started overheat',
        'started shading',
        'cleared overheat',
        'cleared shading',
        'started low_output',
        'started panel_cut',
        'cleared low_output',
        'cleared panel_cut',
      ],
      ['overheat cleared', 'shading cleared', 'low_output cleared', 'panel_cut cleared'],
    ],
  ])('%s opens and clears the expected faults', async (name, pushes, faults) => {
    const result = await play(name)
    expect(result.statuses.every((status) => status === 200)).toBe(true)
    expect(result.pushes.toSorted()).toEqual(pushes.toSorted())
    expect(result.faults).toEqual(faults)
  })

  it('demo opens and clears each step as a demo fault with the demo push text', async () => {
    const result = await play('demo')
    expect(result.statuses.every((status) => status === 200)).toBe(true)
    expect(result.faults).toEqual([
      'overheat cleared',
      'shading cleared',
      'low_output cleared',
      'panel_cut cleared',
    ])
    expect(result.rows.every((row) => row.demo)).toBe(true)
    // A switch clears the old step and opens the new one on the same reading.
    expect(result.pushes.toSorted()).toEqual(
      [
        'started overheat',
        'cleared overheat',
        'started shading',
        'cleared shading',
        'started low_output',
        'cleared low_output',
        'started panel_cut',
        'cleared panel_cut',
      ].toSorted(),
    )
    for (const event of result.events.filter((e) => e.kind === 'started')) {
      expect(event.fault.demo).toBe(true)
      expect(pushText(event.fault, event.kind, 'en').body).toBe('Started from the demo button')
    }
  })

  it('offline opens on the server while unplugged and clears when back', async () => {
    const result = await play('offline')
    expect(result.faults).toEqual(['offline cleared'])
    expect(result.pushes).toContain('cleared offline')
  })

  it('a wrong device key gets 401 and opens nothing', async () => {
    const result = await play('cut', 'wrong-device-key-0123456789abcdef-xyz')
    expect(result.statuses.every((status) => status === 401)).toBe(true)
    expect(result.faults).toEqual([])
    expect(result.pushes).toEqual([])
  })
})
