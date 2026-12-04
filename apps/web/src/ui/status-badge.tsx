import { cva } from 'class-variance-authority'
import { Trans, useTranslation } from 'react-i18next'
import { bidiComponents } from './trans-components'
import { cn } from './cn'
import { icons } from './icons'

export type StatusKind = 'online' | 'connecting' | 'reconnecting' | 'offline' | 'night' | 'demo'

// shadcn badge, retuned: each kind has its icon and its word, never colour alone.
const badgeVariants = cva(
  [
    'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-small whitespace-nowrap',
    'transition-colors duration-(--dur-mod-1)',
    '[&_svg]:size-3.5 [&_svg]:shrink-0',
  ],
  {
    variants: {
      kind: {
        online: 'bg-ok text-ok-foreground',
        connecting: 'bg-surface-raised text-muted-foreground',
        reconnecting: 'bg-surface-raised text-muted-foreground',
        offline: 'bg-critical text-critical-foreground',
        night: 'bg-surface-raised text-muted-foreground',
        demo: 'border border-dashed border-demo-dashed bg-demo text-demo-foreground',
      },
    },
  },
)

/** `offline` carries its seconds (the caller computes now minus `lastSeenAt`). */
export type StatusBadgeProps = (
  | { readonly kind: Exclude<StatusKind, 'offline'>; readonly offlineSeconds?: never }
  | { readonly kind: 'offline'; readonly offlineSeconds: number }
) & { readonly className?: string }

export function StatusBadge(props: StatusBadgeProps) {
  const { t } = useTranslation()
  return (
    <span data-slot="badge" className={cn(badgeVariants({ kind: props.kind }), props.className)}>
      <BadgeIcon kind={props.kind} />
      {props.kind === 'offline' ? (
        <span>
          <Trans
            i18nKey="status.offline"
            values={{ seconds: Math.max(0, Math.floor(props.offlineSeconds)) }}
            components={bidiComponents}
          />
        </span>
      ) : (
        <span>{t(`status.${props.kind}`)}</span>
      )}
    </span>
  )
}

function BadgeIcon({ kind }: { readonly kind: StatusKind }) {
  switch (kind) {
    case 'online':
      return <span aria-hidden="true" className="size-2 rounded-full bg-online-dot" />
    case 'connecting':
      return <icons.connecting aria-hidden="true" />
    case 'reconnecting':
      return <icons.reconnecting aria-hidden="true" />
    case 'offline':
      return <icons.offline aria-hidden="true" />
    case 'night':
      return <icons.night aria-hidden="true" />
    case 'demo':
      return <icons.demo aria-hidden="true" />
    default:
      return kind satisfies never
  }
}
