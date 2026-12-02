import { describe, expect, it } from 'vitest'
import { parseEnv } from './env.ts'

const DATABASE_URL = 'postgresql://u:p@ep-x-pooler.eu.aws.neon.tech/neondb?sslmode=require'

describe('parseEnv', () => {
  it('applies defaults and treats an empty APP_ORIGIN as unset', () => {
    expect(parseEnv({ DATABASE_URL, APP_ORIGIN: '' })).toEqual({
      ok: true,
      value: { PORT: 8787, APP_ORIGIN: undefined, DATABASE_URL },
    })
  })

  it('fails with a readable message when DATABASE_URL is missing or not postgres', () => {
    const missing = parseEnv({})
    expect(missing.ok).toBe(false)
    expect(missing.ok ? '' : missing.error).toContain('DATABASE_URL')
    expect(parseEnv({ DATABASE_URL: 'https://example.com' }).ok).toBe(false)
  })
})
