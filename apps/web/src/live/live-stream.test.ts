import type { SseEvent } from '@solar/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STREAM_SILENT_MS, type LinkState } from './live-model'
import { STREAM_RETRY_MS, startLiveStream, type StreamSource } from './live-stream'

type Listener = (event: MessageEvent<string>) => void

/** A stand in for `EventSource`: the test fires its events by hand. */
const fakeSource = () => {
  const listeners = new Map<string, Listener[]>()
  const source = {
    readyState: 0,
    closed: false,
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener])
    },
    close: () => {
      source.closed = true
      source.readyState = 2
    },
    fire: (type: string, data = '') => {
      for (const listener of listeners.get(type) ?? []) {
        listener(new MessageEvent<string>(type, { data }))
      }
    },
  }
  return source
}

const setup = () => {
  const sources: ReturnType<typeof fakeSource>[] = []
  const links: LinkState[] = []
  const events: SseEvent[] = []
  const reconnected = { count: 0 }
  const stream = startLiveStream({
    open: (): StreamSource => {
      const source = fakeSource()
      sources.push(source)
      return source
    },
    now: Date.now,
    onEvent: (event) => events.push(event),
    onLink: (link) => links.push(link),
    onReconnected: () => {
      reconnected.count += 1
    },
  })
  const latest = () => {
    const source = sources.at(-1)
    if (source === undefined) throw new Error('no source')
    return source
  }
  return { stream, sources, links, events, reconnected, latest }
}

describe('startLiveStream (AC-4, AC-6)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens, passes valid events on, and drops a bad one', () => {
    const { latest, links, events, reconnected } = setup()
    latest().fire('open')
    latest().fire('ping', '{}')
    latest().fire('reading', '{"nope":1}')
    latest().fire('board', 'not json')
    expect(links).toEqual(['open'])
    expect(events).toEqual([{ event: 'ping', data: {} }])
    // The first open is not a reconnect: the snapshot was just fetched.
    expect(reconnected.count).toBe(0)
  })

  it('goes reconnecting after 45 s of silence, reopens, and refetches once back', () => {
    const { latest, sources, links, reconnected } = setup()
    latest().fire('open')
    vi.advanceTimersByTime(STREAM_SILENT_MS - 1)
    expect(links).toEqual(['open'])

    vi.advanceTimersByTime(1)
    expect(links).toEqual(['open', 'reconnecting'])
    expect(sources).toHaveLength(2)
    expect(sources[0]?.closed).toBe(true)

    latest().fire('open')
    expect(links).toEqual(['open', 'reconnecting', 'open'])
    expect(reconnected.count).toBe(1)
  })

  it('every event restarts the watchdog, pings included', () => {
    const { latest, links } = setup()
    latest().fire('open')
    for (let i = 0; i < 5; i += 1) {
      vi.advanceTimersByTime(20_000)
      latest().fire('ping', '{}')
    }
    expect(links).toEqual(['open'])
  })

  it('an error while open shows reconnecting; the browser reopen refetches', () => {
    const { latest, sources, links, reconnected } = setup()
    latest().fire('open')
    latest().fire('error')
    expect(links).toEqual(['open', 'reconnecting'])
    // Still connecting (readyState 0): the browser retries itself, no new source.
    vi.advanceTimersByTime(STREAM_RETRY_MS)
    expect(sources).toHaveLength(1)
    latest().fire('open')
    expect(links.at(-1)).toBe('open')
    expect(reconnected.count).toBe(1)
  })

  it('a closed stream is reopened after the retry wait', () => {
    const { latest, sources, links } = setup()
    latest().readyState = 2
    latest().fire('error')
    // The first connect stays connecting (Link state table).
    expect(links).toEqual([])
    vi.advanceTimersByTime(STREAM_RETRY_MS)
    expect(sources).toHaveLength(2)
  })

  it('check() catches silence a throttled background timer missed', () => {
    const { latest, stream, links } = setup()
    latest().fire('open')
    // Move the clock without firing timers, as a hidden page would.
    vi.setSystemTime(Date.now() + STREAM_SILENT_MS)
    stream.check()
    expect(links).toEqual(['open', 'reconnecting'])
  })

  it('ignores the old source after a reopen, and everything after stop', () => {
    const { latest, sources, stream, links } = setup()
    latest().fire('open')
    vi.advanceTimersByTime(STREAM_SILENT_MS)
    sources[0]?.fire('open')
    expect(links).toEqual(['open', 'reconnecting'])
    stream.stop()
    latest().fire('open')
    expect(links).toEqual(['open', 'reconnecting'])
    expect(latest().closed).toBe(true)
  })
})
