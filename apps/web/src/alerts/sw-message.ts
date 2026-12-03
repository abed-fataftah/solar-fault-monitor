// The one message the service worker posts to an open window (spec 0005,
// AC-12). Shared by sw.ts and main.tsx; pure, no DOM or worker APIs.
import { FAULT_URL_PATTERN } from '@solar/shared'

export type NavigateMessage = { readonly type: 'navigate'; readonly url: string }

/** Only `/` or one alert card: never an outside URL. */
export const isAppUrl = (url: unknown): url is string =>
  typeof url === 'string' && (url === '/' || FAULT_URL_PATTERN.test(url))

export const isNavigateMessage = (data: unknown): data is NavigateMessage =>
  typeof data === 'object' &&
  data !== null &&
  'type' in data &&
  data.type === 'navigate' &&
  'url' in data &&
  isAppUrl(data.url)
