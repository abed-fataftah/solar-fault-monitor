// The board secret check (spec 0005, AC-4): SHA-256 of both sides compared in
// constant time, before the body is read.
import { createHash, timingSafeEqual } from 'node:crypto'
import type { MiddlewareHandler } from 'hono'
import { apiError } from '../http.ts'

const digest = (text: string): Buffer => createHash('sha256').update(text, 'utf8').digest()

/** True when `sent` equals `expected`, in time that does not depend on where they differ. */
export const deviceKeyMatches = (sent: string | undefined, expected: string): boolean =>
  sent !== undefined && timingSafeEqual(digest(sent), digest(expected))

export const requireDeviceKey =
  (deviceKey: string): MiddlewareHandler =>
  async (c, next) => {
    if (!deviceKeyMatches(c.req.header('X-Device-Key'), deviceKey)) {
      return c.json(apiError('unauthorized'), 401)
    }
    await next()
  }
