import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { cn } from './cn'
import { icons } from './icons'
import { LIVE_REGION_ID } from './live-region'
import { TabBar } from './tab-bar'
import { TAB_ITEMS, type TabKey } from './tab-items'
import { ToastProvider, ToastViewport, TOAST_DURATION_MS } from './toast'

const tabForPath = (pathname: string): TabKey | null =>
  TAB_ITEMS.find((item) => item.href === pathname)?.key ?? null

export type AppShellProps = {
  readonly children: ReactNode
  /** Controls at the end of the header: the status badge and the language button. */
  readonly header?: ReactNode
  /** The active tab; by default the one whose link matches the current path. */
  readonly activeTab?: TabKey | null
  /** False on a screen you leave with its back button (`/limits`, spec 0014, AC-10). */
  readonly tabBar?: boolean
}

/**
 * The page frame (spec 0004): width per breakpoint, side padding, the floating
 * tab bar on phone and tablet (tabs in the header at 1024 px and up), the
 * bottom clearance so focus never hides under the bar, the one polite live
 * region, and the toast viewport.
 */
export function AppShell({ children, header, activeTab, tabBar = true }: AppShellProps) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const active = activeTab === undefined ? tabForPath(pathname) : activeTab
  const width =
    'mx-auto w-full max-w-(--layout-max-phone) md:max-w-(--layout-max-tablet) lg:max-w-(--layout-max-laptop)'

  return (
    <ToastProvider swipeDirection="down" duration={TOAST_DURATION_MS}>
      <div className="min-h-dvh bg-background text-foreground">
        <header
          className={cn(width, 'flex items-center justify-between gap-3 px-5 pt-[18px] pb-2.5')}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex size-[30px] items-center justify-center rounded-chip bg-brand text-brand-foreground">
              <icons.logo aria-hidden="true" className="size-[18px]" strokeWidth={1.8} />
            </span>
            <span className="text-wordmark font-semibold">{t('app.name')}</span>
          </div>
          {tabBar && <TabBar activeKey={active} placement="inline" className="hidden lg:block" />}
          {header !== undefined && <div className="flex items-center gap-2.5">{header}</div>}
        </header>

        <main
          id="main"
          className={cn(width, 'px-4 lg:pb-8', tabBar ? 'pb-(--tabbar-clearance)' : 'pb-8')}
        >
          {children}
        </main>

        {tabBar && <TabBar activeKey={active} placement="floating" className="lg:hidden" />}

        <div id={LIVE_REGION_ID} aria-live="polite" aria-atomic="true" className="sr-only" />
        <ToastViewport />
      </div>
    </ToastProvider>
  )
}
