import { describe, expect, it } from 'vitest'
import { parseEnv } from './env.ts'

const BASE = {
  DATABASE_URL: 'postgresql://u:p@ep-x-pooler.eu.aws.neon.tech/neondb?sslmode=require',
  DEVICE_KEY: 'a'.repeat(32),
  ADMIN_KEY: 'b'.repeat(32),
  VAPID_PUBLIC_KEY: 'public',
  VAPID_PRIVATE_KEY: 'private',
  VAPID_SUBJECT: 'mailto:owner@example.com',
}

describe('parseEnv', () => {
  it('applies defaults and treats an empty APP_ORIGIN as unset', () => {
    expect(parseEnv({ ...BASE, APP_ORIGIN: '' })).toEqual({
      ok: true,
      value: { PORT: 8787, APP_ORIGIN: undefined, ...BASE },
    })
  })

  it('fails with a readable message when DATABASE_URL is missing or not postgres', () => {
    const missing = parseEnv({ ...BASE, DATABASE_URL: undefined })
    expect(missing.ok).toBe(false)
    expect(missing.ok ? '' : missing.error).toContain('DATABASE_URL')
    expect(parseEnv({ ...BASE, DATABASE_URL: 'https://example.com' }).ok).toBe(false)
  })

  it('refuses to boot without the device key and the VAPID keys (spec 0005)', () => {
    const short = parseEnv({ ...BASE, DEVICE_KEY: 'short' })
    expect(short.ok ? '' : short.error).toContain('DEVICE_KEY')
    for (const key of ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const) {
      const result = parseEnv({ ...BASE, [key]: undefined })
      expect(result.ok ? '' : result.error).toContain(key)
    }
    expect(parseEnv({ ...BASE, VAPID_SUBJECT: 'owner@example.com' }).ok).toBe(false)
    expect(parseEnv({ ...BASE, VAPID_SUBJECT: 'https://solar.example' }).ok).toBe(true)
  })

  it('refuses to boot without a 32 character ADMIN_KEY (spec 0014, AC-14)', () => {
    for (const ADMIN_KEY of [undefined, 'short']) {
      const result = parseEnv({ ...BASE, ADMIN_KEY })
      expect(result.ok ? '' : result.error).toContain('ADMIN_KEY')
    }
  })
})
