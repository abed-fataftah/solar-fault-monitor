import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './ui/theme.css'
import { App } from './App.tsx'
import { initI18n } from './i18n'

// i18next starts synchronously and sets <html lang dir> before the first render.
initI18n()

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
      <App />
    </StrictMode>,
  )
}
