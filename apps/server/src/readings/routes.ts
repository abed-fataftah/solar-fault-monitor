// `POST /api/readings` (spec 0005, "Server request flow"): body limit, device
// key, schema, one clock, one transaction, answer, then push after the commit.
import { ReadingPostSchema, limitsToSend, type ReadingPostResponse } from '@solar/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { apiError, readBody } from '../http.ts'
import type { AppDeps } from '../app.ts'
import { requireDeviceKey } from './device-key.ts'

export const READING_BODY_LIMIT = 8 * 1024

export const readingRoutes = (deps: AppDeps) =>
  new Hono().post(
    '/',
    bodyLimit({
      maxSize: READING_BODY_LIMIT,
      onError: (c) => c.json(apiError('too_large'), 413),
    }),
    requireDeviceKey(deps.deviceKey),
    async (c) => {
      const body = await readBody(c, ReadingPostSchema)
      if (!body.ok) return c.json(apiError('invalid_reading', body.error), 422)

      // Taken before the transaction waits for the board row lock, so two posts
      // racing could commit out of time order. One board posts one at a time,
      // and the ESP32 retry heals a refused clear, so this is accepted.
      const receivedAt = deps.now()
      const result = await deps.store.ingestReading({ post: body.value, receivedAt })

      // After the commit: the phones on the stream first, then the push, never
      // awaited, so the ESP32 gets its answer first.
      if (result.reading !== null) deps.live.publish({ event: 'reading', data: result.reading })
      for (const { fault } of result.events) deps.live.publish({ event: 'fault', data: fault })
      deps.live.publishBoard(result.board)
      void deps.push.dispatch(result.events)

      // The limits set from the app ride back while the board still reports
      // others (spec 0014, AC-5); duplicates follow the same rule.
      const limits = limitsToSend(deps.settings.get().set, result.board.limits)
      return c.json<ReadingPostResponse>({
        ok: true,
        duplicate: result.duplicate,
        ...(limits === null ? {} : { limits }),
      })
    },
  )
