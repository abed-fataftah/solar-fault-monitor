import { icons } from './icons'

export type TabKey = 'live' | 'panel' | 'history' | 'charts'

type TabItem = { readonly key: TabKey; readonly href: string; readonly icon: typeof icons.live }

/** Fixed items; their routes come with features 7, 8, 11 and 12. */
export const TAB_ITEMS: readonly TabItem[] = [
  { key: 'live', href: '/', icon: icons.live },
  { key: 'panel', href: '/panel', icon: icons.panel },
  { key: 'history', href: '/history', icon: icons.history },
  { key: 'charts', href: '/charts', icon: icons.charts },
]
