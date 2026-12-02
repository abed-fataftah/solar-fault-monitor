// Env is validated once at boot and fails fast (root AGENTS.md, Rules).
import { err, ok, type Result } from '@solar/shared'
import { z } from 'zod'

const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value)

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(8787),
  /** The web app's URL, the only origin CORS allows. Empty locally (Vite proxies /api). */
  APP_ORIGIN: z.preprocess(emptyToUndefined, z.url().optional()),
  /** Neon pooled connection string (runtime). Migrations use DATABASE_URL_DIRECT via drizzle-kit. */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
})

export type Env = z.infer<typeof EnvSchema>

export const parseEnv = (
  source: Readonly<Record<string, string | undefined>>,
): Result<Env, string> => {
  const parsed = EnvSchema.safeParse(source)
  return parsed.success
    ? ok(parsed.data)
    : err(
        parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
      )
}
