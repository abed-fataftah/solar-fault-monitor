import { useCallback, useSyncExternalStore } from 'react'

/** Whether `query` matches now, following its `change` events (a tablet rotating). */
export const useMediaQuery = (query: string): boolean => {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

/** The laptop breakpoint (`lg`): the Live screen shows the scene beside the readings. */
export const LAPTOP_QUERY = '(min-width: 1024px)'
