// `GET /api/readings/latest` and `GET /api/stream` (spec 0001, 0002; spec 0006).
// The snapshot paints the screen; the stream keeps it current with no replay.
import { API_ROUTES, type LiveSnapshot, type SseEvent } from '@solar/shared'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import type { AppDeps } from '../app.ts'
import { apiError } from '../http.ts'

/** A comment line every 20 s keeps proxies and the phone from closing an idle stream (spec 0001). */
export const HEARTBEAT_MS = 20_000

export const liveRoutes = (deps: AppDeps) =>
  new Hono()
    .get(API_ROUTES.latest, async (c) => {
      c.header('Cache-Control', 'no-store')
      return c.json<LiveSnapshot>(await deps.store.snapshot())
    })
    .get(API_ROUTES.stream, (c) => {
      // Events that arrive between the subscribe and the stream opening wait here.
      const queue: SseEvent[] = []
      const wake: { next: (() => void) | null } = { next: null }
      const unsubscribe = deps.live.subscribe((event) => {
        queue.push(event)
        wake.next?.()
      })
      if (unsubscribe === null) {
        deps.log.warn('live stream refused, client cap reached', {})
        return c.json(apiError('internal'), 503)
      }

      // Render's proxy must not buffer the stream.
      c.header('X-Accel-Buffering', 'no')
      return streamSSE(
        c,
        async (stream) => {
          const state = { open: true }
          stream.onAbort(() => {
            state.open = false
            unsubscribe()
            wake.next?.()
          })
          await stream.write(': connected\n\n')

          while (state.open) {
            const event = queue.shift()
            if (event !== undefined) {
              await stream.writeSSE({ event: event.event, data: JSON.stringify(event.data) })
              continue
            }
            // Sleep until an event arrives, the client leaves, or the heartbeat is due.
            const beat = await new Promise<boolean>((resolve) => {
              const timer = setTimeout(() => resolve(true), HEARTBEAT_MS)
              wake.next = () => {
                clearTimeout(timer)
                resolve(false)
              }
            })
            wake.next = null
            if (beat && state.open) await stream.write(': heartbeat\n\n')
          }
        },
        async (error, stream) => {
          deps.log.warn('live stream error', { error: error.message })
          unsubscribe()
          await stream.close()
        },
      )
    })
