import { useEffect, useState } from 'react'
import { API_ROUTES, type HealthResponse } from '@solar/shared'
import { API_URL } from './api.ts'

type ServerState = 'connecting' | 'online' | 'unreachable'

// An empty shell for the scaffold. The real screens (live readings, 3D panel,
// alerts) and the visual design come with their own features.
function App() {
  const [server, setServer] = useState<ServerState>('connecting')

  useEffect(() => {
    const controller = new AbortController()
    // The free server may be asleep, so give it time to wake up.
    const timeout = setTimeout(() => controller.abort(), 65_000)

    fetch(`${API_URL}${API_ROUTES.health}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<HealthResponse>) : Promise.reject(res)))
      .then((body) => setServer(body.status === 'ok' ? 'online' : 'unreachable'))
      .catch(() => setServer('unreachable'))
      .finally(() => clearTimeout(timeout))

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [])

  const label = {
    connecting: 'Connecting to the server…',
    online: 'Server online',
    unreachable: 'Server unreachable',
  }[server]

  return (
    <main>
      <h1>Solar Fault Monitor</h1>
      <p role="status" data-state={server}>
        {label}
      </p>
    </main>
  )
}

export default App
