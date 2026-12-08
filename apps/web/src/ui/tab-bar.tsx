import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { cn } from './cn'
import { TAB_ITEMS, type TabKey } from './tab-items'

export type TabBarProps = {
  readonly activeKey: TabKey | null
  /** `floating`: the phone bar, 16 px above the screen edge. `inline`: in the laptop header. */
  readonly placement: 'floating' | 'inline'
  readonly className?: string
}

export function TabBar({ activeKey, placement, className }: TabBarProps) {
  const { t } = useTranslation()
  const floating = placement === 'floating'
  return (
    <nav
      data-slot="tab-bar"
      className={cn(
        'rounded-sheet bg-card p-1.5',
        floating &&
          'fixed inset-x-4 bottom-4 z-10 mx-auto max-w-[calc(var(--layout-max-phone)-2rem)]',
        className,
      )}
    >
      <ul className="flex gap-1">
        {TAB_ITEMS.map(({ key, href, icon: Icon }) => {
          const active = key === activeKey
          return (
            <li key={key} className="flex-1">
              {/* A router link: moving between tabs keeps the app (and its stream) alive. */}
              <Link
                to={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center justify-center rounded-tab text-micro font-medium whitespace-nowrap transition-colors',
                  floating ? 'min-h-13 flex-col gap-[3px] px-2' : 'min-h-11 gap-2 px-4',
                  active ? 'bg-brand text-brand-foreground' : 'text-subtle hover:text-foreground',
                )}
              >
                <Icon aria-hidden="true" className="size-[22px]" strokeWidth={1.7} />
                {t(`tabs.${key}`)}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
