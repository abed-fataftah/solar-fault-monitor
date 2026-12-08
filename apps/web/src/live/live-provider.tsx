import type { FaultDto } from '@solar/shared'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router'
import { announce } from '@/ui/live-region'
import { LiveContext } from './live-context'
import { useLive } from './use-live'

/**
 * The parent route of `/`, `/panel` and `/history` (spec 0007, AC-9; spec
 * 0010, AC-2): one live stream for every tab, so moving between them never
 * reconnects. A newly opened fault is announced here, once, whichever screen
 * is showing. Screens read it with
 * `useLiveData` (`live-context.ts`, kept apart so fast refresh works here).
 */
export function LiveLayout() {
  const { t } = useTranslation()
  const live = useLive((fault: FaultDto) => announce(t(`faults.${fault.type}.title`)))
  return (
    <LiveContext value={live}>
      <Outlet />
    </LiveContext>
  )
}
