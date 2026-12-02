import { defineConfig } from 'tsup'

// One bundled file for production. The shared package is source only,
// so it is bundled in here instead of being built on its own.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  clean: true,
  noExternal: ['@solar/shared'],
})
