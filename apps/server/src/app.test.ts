import { describe, expect, it } from 'vitest'
import { API_ROUTES, type HealthResponse } from '@solar/shared'
import { createApp } from './app.ts'

describe('GET /api/health', () => {
  it('answers ok without touching the database', async () => {
    const res = await createApp({}).request(API_ROUTES.health)

    expect(res.status).toBe(200)
    const body = (await res.json()) as HealthResponse
    expect(body.status).toBe('ok')
    expect(body.service).toBe('solar-server')
    expect(Number.isNaN(Date.parse(body.time))).toBe(false)
  })

  it('allows only the app origin through CORS', async () => {
    const app = createApp({ appOrigin: 'https://app.example' })
    const res = await app.request(API_ROUTES.health, {
      headers: { Origin: 'https://app.example' },
    })

    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example')
  })
})
