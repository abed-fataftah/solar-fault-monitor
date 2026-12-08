// Code shared by the server and the web app: the contract from spec 0002.

export * from './result'
export * from './faults/faults'
export * from './readings/readings'
export * from './serial/serial'
export * from './serial/fixtures'
export * from './api/api'
export * from './api/series'
export * from './text/text'
export * from './eval/eval'
export * from './limits/limits'

export const API_ROUTES = {
  health: '/api/health',
  readings: '/api/readings',
  latest: '/api/readings/latest',
  series: '/api/readings/series',
  stream: '/api/stream',
  faults: '/api/faults',
  fault: (id: number) => `/api/faults/${id}`,
  pushSubscribe: '/api/push/subscribe',
  pushUnsubscribe: '/api/push/unsubscribe',
  pushReceipts: '/api/push/receipts',
  evalState: '/api/eval/state',
  evalSessions: '/api/eval/sessions',
  evalSessionEnd: (id: number) => `/api/eval/sessions/${id}/end`,
  evalSessionExclude: (id: number) => `/api/eval/sessions/${id}/exclude`,
  evalRuns: '/api/eval/runs',
  evalRun: (id: number) => `/api/eval/runs/${id}`,
  evalRunRestore: (id: number) => `/api/eval/runs/${id}/restore`,
  evalRunEnd: (id: number) => `/api/eval/runs/${id}/end`,
  evalRunInvalidate: (id: number) => `/api/eval/runs/${id}/invalidate`,
  evalReport: '/api/eval/report',
  limits: '/api/limits',
} as const

export type HealthResponse = {
  status: 'ok'
  service: 'solar-server'
  time: string
  /** When this server process started; the eval runner watches it for restarts (spec 0012). */
  bootedAt: string
}
