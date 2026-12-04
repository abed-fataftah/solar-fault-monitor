import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import './ui/theme.css'
import { FaultPage } from './alerts/fault-page'
import { ServiceWorkerNavigation } from './alerts/sw-navigation'
import { initI18n } from './i18n'
import { LivePage } from './live/live-page'

// i18next starts synchronously and sets <html lang dir> before the first render.
initI18n()

const queryClient = new QueryClient()

const root = createRoot(document.getElementById('root')!)

// The /ui showcase exists only in `pnpm dev`: in a production build
// import.meta.env.DEV is false, so this import is dropped from dist.
if (import.meta.env.DEV && window.location.pathname === '/ui') {
  void Promise.all([import('./ui/showcase/showcase'), import('./ui/showcase/params')]).then(
    ([{ Showcase }, { applyShowcaseParams }]) => {
      applyShowcaseParams()
      root.render(
        <StrictMode>
          <Showcase />
        </StrictMode>,
      )
    },
  )
} else {
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <ServiceWorkerNavigation />
          <Routes>
            <Route path="/" element={<LivePage />} />
            <Route path="/faults/:id" element={<FaultPage />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
}
