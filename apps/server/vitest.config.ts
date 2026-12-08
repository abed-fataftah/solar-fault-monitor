import { defineConfig } from 'vitest/config'

// The *.db.test.ts suites share the Neon dev branch, and one of them commits
// real rows (spec 0005, AC-6 concurrency). Running files one at a time keeps
// them from tripping each other's "one open fault per type" index.
export default defineConfig({
  test: {
    fileParallelism: false,
  },
})
