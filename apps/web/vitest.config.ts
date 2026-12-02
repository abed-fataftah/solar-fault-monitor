import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Tests run in plain Node: no PWA plugin, no browser. They read source files
// and pure modules (tokens, motion, fault-part, format, locales).
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
