// The SSE link as a plain function (spec 0006, Link state): opens the stream,
// parses each event, tracks `connecting | open | reconnecting`, and reopens a
// stream that errored for good or went silent for 45 s. No React, so it is
// tested with a fake EventSource and fake timers; `useLive` wraps it.
import { SseEventSchema, type SseEvent, type SseEventName } from '@solar/shared'
import { nextLink, STREAM_SILENT_MS, type LinkSignal, type LinkState } from './live-model'

/** The part of `EventSource` the link uses. */
export type StreamSource = {
  readonly readyState: number
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void
  close(): void
}

/** `EventSource.CLOSED`, kept here so tests run without a DOM. */
const CLOSED = 2

/** Wait before reopening a stream the server answered with an error. */
export const STREAM_RETRY_MS = 5000

export const STREAM_EVENT_NAMES: readonly SseEventName[] = [
  'reading',
  'fault',
  'board',
  // After a limits save, so every open phone updates (spec 0014, AC-13).
  'limits',
  'ping',
]

export type LiveStreamDeps = {
  readonly open: () => StreamSource
  readonly now: () => number
  /** Every valid event, `ping` included. A bad one is dropped (the next refetch fixes the screen). */
  readonly onEvent: (event: SseEvent) => void
  readonly onLink: (link: LinkState) => void
  /** The stream opened again after a drop: refetch the snapshot, there is no replay. */
  readonly onReconnected: () => void
}

export type LiveStream = {
  /** Runs the silence check now (a hidden page may have throttled the watchdog). */
  readonly check: () => void
  readonly stop: () => void
}

const parseEvent = (message: MessageEvent<string>): SseEvent | null => {
  const data = (() => {
    try {
      return JSON.parse(message.data) as unknown
    } catch {
      return null
    }
  })()
  const parsed = SseEventSchema.safeParse({ event: message.type, data })
  return parsed.success ? parsed.data : null
}

export const startLiveStream = (deps: LiveStreamDeps): LiveStream => {
  const state: {
    link: LinkState
    source: StreamSource | null
    retry: ReturnType<typeof setTimeout> | null
    watchdog: ReturnType<typeof setTimeout> | null
    lastEventAt: number
    dropped: boolean
    stopped: boolean
  } = {
    link: 'connecting',
    source: null,
    retry: null,
    watchdog: null,
    lastEventAt: deps.now(),
    dropped: false,
    stopped: false,
  }

  const signal = (what: LinkSignal) => {
    const next = nextLink(state.link, what)
    if (next === state.link) return
    state.link = next
    deps.onLink(next)
  }

  const clearWatchdog = () => {
    if (state.watchdog !== null) clearTimeout(state.watchdog)
    state.watchdog = null
  }

  const silent = () => {
    if (state.stopped || state.link !== 'open') return
    clearWatchdog()
    state.dropped = true
    signal('silent')
    // The browser thinks this stream is fine, so close it and open a new one.
    state.source?.close()
    connect()
  }

  // Anything from the server, an event or the open itself, proves the link alive.
  const heard = () => {
    state.lastEventAt = deps.now()
    clearWatchdog()
    state.watchdog = setTimeout(silent, STREAM_SILENT_MS)
  }

  function connect() {
    if (state.retry !== null) clearTimeout(state.retry)
    state.retry = null
    const source = deps.open()
    state.source = source
    const current = () => !state.stopped && state.source === source

    const onMessage = (message: MessageEvent<string>) => {
      if (!current()) return
      heard()
      const event = parseEvent(message)
      if (event !== null) deps.onEvent(event)
    }
    for (const name of STREAM_EVENT_NAMES) source.addEventListener(name, onMessage)

    source.addEventListener('open', () => {
      if (!current()) return
      heard()
      signal('open')
      if (!state.dropped) return
      state.dropped = false
      deps.onReconnected()
    })

    source.addEventListener('error', () => {
      if (!current()) return
      clearWatchdog()
      state.dropped = true
      signal('error')
      // A network drop reconnects on its own; an error answer (a waking
      // server's 502, the client cap's 503) closes it for good, so reopen.
      if (source.readyState === CLOSED && state.retry === null) {
        state.retry = setTimeout(connect, STREAM_RETRY_MS)
      }
    })
  }
  connect()

  return {
    check: () => {
      if (state.link === 'open' && deps.now() - state.lastEventAt >= STREAM_SILENT_MS) silent()
    },
    stop: () => {
      state.stopped = true
      clearWatchdog()
      if (state.retry !== null) clearTimeout(state.retry)
      state.source?.close()
    },
  }
}
