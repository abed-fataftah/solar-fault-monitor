import { LanguageButton } from '@/ui/language-button'
import { StatusBadge } from '@/ui/status-badge'
import { secondsSince, type LiveView, type MainBadge } from './live-model'
import { useNow } from './use-live'

/** The header controls of Live and 3D panel: extra badge, main badge, language. */
export function LiveHeader({ view }: { readonly view: LiveView }) {
  return (
    <>
      {view.extra !== null && <StatusBadge kind={view.extra} className="max-sm:hidden" />}
      <MainStatusBadge main={view.main} />
      <LanguageButton />
    </>
  )
}

function MainStatusBadge({ main }: { readonly main: MainBadge }) {
  const offlineSince = main.kind === 'offline' ? main.since : null
  const now = useNow(offlineSince !== null)
  return main.kind === 'offline' ? (
    <StatusBadge kind="offline" offlineSeconds={secondsSince(main.since, now)} />
  ) : (
    <StatusBadge kind={main.kind} />
  )
}
