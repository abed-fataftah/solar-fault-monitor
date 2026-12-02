// Code shared by the server and the web app.
// The reading and fault schemas (Zod) land here with feature 3.

export const API_ROUTES = {
  health: '/api/health',
} as const

export type HealthResponse = {
  status: 'ok'
  service: 'solar-server'
  time: string
}
