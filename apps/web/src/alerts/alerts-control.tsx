import { useTranslation } from 'react-i18next'
import { Switch } from '@/ui/switch'
import { Toast } from '@/ui/toast'
import type { AlertsState } from './push-subscription'
import { useAlerts } from './use-alerts'

const HINT_KEY = {
  not_installed: 'alerts.installHint',
  blocked: 'alerts.blocked',
  unsupported: 'alerts.unsupported',
} as const satisfies Partial<Record<AlertsState, string>>

/**
 * The alerts switch on the root screen (spec 0005, AC-11), or the one line hint
 * that says why there is no switch here.
 */
export function AlertsControl() {
  const { t } = useTranslation()
  const { state, setOn, failed, reason, dismissFailure } = useAlerts()

  return (
    <div className="px-1 pb-2">
      {state === 'not_installed' || state === 'blocked' || state === 'unsupported' ? (
        <p className="text-small text-muted-foreground">{t(HINT_KEY[state])}</p>
      ) : (
        <Switch
          label="alerts.label"
          checked={state === 'on'}
          disabled={state === 'busy'}
          onCheckedChange={setOn}
        />
      )}
      {reason !== null && state === 'off' ? (
        <p className="text-small text-muted-foreground">{t('alerts.reason', { reason })}</p>
      ) : null}
      <Toast
        title={t('alerts.failed')}
        open={failed}
        onOpenChange={(open) => {
          if (!open) dismissFailure()
        }}
      />
    </div>
  )
}
