import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The app ground colour (spec 0004, AC-12). Kept in step with `background`
// in src/ui/theme.css; the manifest cannot read CSS.
const APP_GROUND = '#0B1026'

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // injectManifest: we write our own service worker (src/sw.ts),
      // because push and notificationclick handlers need custom code.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Solar Fault Monitor',
        short_name: 'Solar',
        description: 'Live readings and fault alerts for your solar panel.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: APP_GROUND,
        theme_color: APP_GROUND,
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      injectManifest: {
        // woff2: the bundled Rubik files, so text keeps its font offline (AC-2).
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // The 3D chunk is larger than Workbox's 2 MiB default, so it would not be
        // precached and the panel would not open offline (spec 0007, AC-10).
        // Its own 400 KB gzip budget is the guard against careless imports.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    // Local dev: the app calls /api on its own origin and Vite forwards it,
    // so no CORS setup is needed on your machine.
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
