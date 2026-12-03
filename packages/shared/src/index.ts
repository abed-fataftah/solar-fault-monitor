// Code shared by the server and the web app: the contract from spec 0002.

export * from './result'
export * from './faults/faults'
export * from './readings/readings'
export * from './serial/serial'
export * from './serial/fixtures'
export * from './api/api'
export * from './text/text'

export const API_ROUTES = {
  health: '/api/health',
  readings: '/api/readings',
  latest: '/api/readings/latest',
  stream: '/api/stream',
  faults: '/api/faults',
  fault: (id: number) => `/api/faults/${id}`,
  pushSubscribe: '/api/push/subscribe',
  pushUnsubscribe: '/api/push/unsubscribe',
} as const

export type HealthResponse = {
  status: 'ok'
  service: 'solar-server'
  time: string
}
