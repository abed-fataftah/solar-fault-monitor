import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router'
import './ui/theme.css'
import { FaultPage } from './alerts/fault-page'
import { ServiceWorkerNavigation } from './alerts/sw-navigation'
import { ChartsPage } from './charts/charts-page'
import { HistoryPage } from './history/history-page'
import { initI18n } from './i18n'
import { LimitsPage } from './limits/limits-page'
import { LivePage } from './live/live-page'
import { LiveLayout } from './live/live-provider'
import { PanelPage } from './panel3d/panel-page'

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
          {/* The tab bar uses router links; the showcase needs a router, not a URL. */}
          <MemoryRouter>
            <Showcase />
          </MemoryRouter>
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
            {/* One live stream for Live, 3D panel, History and Charts; the fault page opens none (spec 0007, AC-9). */}
            <Route element={<LiveLayout />}>
              <Route path="/" element={<LivePage />} />
              <Route path="/panel" element={<PanelPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/charts" element={<ChartsPage />} />
              {/* Inside the layout, so `board` stays live for the badges (spec 0014, AC-10). */}
              <Route path="/limits" element={<LimitsPage />} />
            </Route>
            <Route path="/faults/:id" element={<FaultPage />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
}
