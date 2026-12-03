import { useEffect, useState } from 'react'
import { API_ROUTES, type HealthResponse } from '@solar/shared'
import { useTranslation } from 'react-i18next'
import { AlertsControl } from './alerts/alerts-control'
import { API_URL } from './api.ts'
import { AppShell } from './ui/app-shell'
import { LanguageButton } from './ui/language-button'
import { StatusBadge } from './ui/status-badge'
import { ValueTile, type Metric } from './ui/value-tile'

type ServerState = 'connecting' | 'online'

const TILES: readonly { readonly metric: Metric; readonly unit: 'W' | 'V' | 'A' | '°C' | '%' }[] = [
  { metric: 'voltage', unit: 'V' },
  { metric: 'current', unit: 'A' },
  { metric: 'temperature', unit: '°C' },
  { metric: 'light', unit: '%' },
]

// The root screen until feature 7 brings live readings: the Live layout in its
// loading state, on the design system, with the server health in the badge.
export function App() {
  const { t } = useTranslation()
  const [server, setServer] = useState<ServerState>('connecting')

  useEffect(() => {
    const controller = new AbortController()
    // The free server may be asleep, so give it time to wake up.
    const timeout = setTimeout(() => controller.abort(), 65_000)

    fetch(`${API_URL}${API_ROUTES.health}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<HealthResponse>) : Promise.reject(res)))
      .then((body) => setServer(body.status === 'ok' ? 'online' : 'connecting'))
      .catch(() => setServer('connecting'))
      .finally(() => clearTimeout(timeout))

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [])

  return (
    <AppShell
      header={
        <>
          <StatusBadge kind={server} />
          <LanguageButton />
        </>
      }
    >
      <h1 className="sr-only">{t('app.name')}</h1>
      <AlertsControl />
      <p role="status" className="px-1 pt-2 pb-3 text-title font-medium">
        {t('common.loading')}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <ValueTile metric="wattage" unit="W" value={null} state="loading" hero />
        {TILES.map(({ metric, unit }) => (
          <ValueTile key={metric} metric={metric} unit={unit} value={null} state="loading" />
        ))}
      </div>
    </AppShell>
  )
}
