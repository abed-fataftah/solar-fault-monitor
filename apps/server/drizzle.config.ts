import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// Migrations need Neon's direct (unpooled) URL (spec 0001). Locally it comes from .env.
if (existsSync('.env')) process.loadEnvFile('.env')

const url = process.env.DATABASE_URL_DIRECT

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: url ?? '' },
  strict: true,
  verbose: true,
})
