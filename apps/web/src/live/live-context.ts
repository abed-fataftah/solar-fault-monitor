import { createContext, use } from 'react'
import type { useLive } from './use-live'

export type LiveData = ReturnType<typeof useLive>

/** Filled by `LiveLayout`, the parent route of `/` and `/panel` (spec 0007, AC-9). */
export const LiveContext = createContext<LiveData | null>(null)

/** The shared snapshot query and link state. Only valid under `LiveLayout`. */
export const useLiveData = (): LiveData => {
  const live = use(LiveContext)
  if (live === null) throw new Error('useLiveData must be used under LiveLayout')
  return live
}
