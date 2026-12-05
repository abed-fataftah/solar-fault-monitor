// The History query's plain parts (spec 0010, AC-5, AC-6, AC-9): the saved
// demo switch, the query key, the request path and the retry rule.
import { API_ROUTES } from '@solar/shared'
import { httpStatus } from '@/api'

export const SHOW_DEMO_KEY = 'solar.history.showDemo'

type ReadStore = Pick<Storage, 'getItem'>
type WriteStore = Pick<Storage, 'setItem'>

/** On unless `"false"` was saved; unreadable storage (private mode) means on. */
export const readShowDemo = (storage: ReadStore): boolean => {
  try {
    return storage.getItem(SHOW_DEMO_KEY) !== 'false'
  } catch {
    return true
  }
}

/** Remembers the switch; a refused write only means it is not remembered. */
export const writeShowDemo = (showDemo: boolean, storage: WriteStore): void => {
  try {
    storage.setItem(SHOW_DEMO_KEY, String(showDemo))
  } catch {
    // Safari private mode: the switch still works for this visit.
  }
}

export const FAULTS_QUERY_ROOT = ['faults'] as const

/** The key carries the server's `demo` param, not the switch. */
export const faultsQueryKey = (showDemo: boolean) =>
  [...FAULTS_QUERY_ROOT, { demo: showDemo ? undefined : false }] as const

export const faultsPath = (showDemo: boolean, cursor: number | undefined): string => {
  const params = new URLSearchParams([
    ...(cursor === undefined ? [] : [['cursor', String(cursor)]]),
    ...(showDemo ? [] : [['demo', 'false']]),
  ])
  const query = params.toString()
  return query === '' ? API_ROUTES.faults : `${API_ROUTES.faults}?${query}`
}

export const MAX_RETRIES = 3

/** Up to 3 retries, never for a 4xx answer. */
export const shouldRetry = (failures: number, error: unknown): boolean => {
  const status = httpStatus(error)
  const clientError = status !== undefined && status >= 400 && status < 500
  return !clientError && failures < MAX_RETRIES
}
