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
  /** The board secret, also in firmware/esp32/include/secrets.h (spec 0005). */
  DEVICE_KEY: z.string().min(32, 'DEVICE_KEY must be at least 32 characters'),
  /** Allows `PUT /api/limits` (spec 0014, AC-14); typed once on the phone. */
  ADMIN_KEY: z.string().min(32, 'ADMIN_KEY must be at least 32 characters'),
  /** From `npx web-push generate-vapid-keys`, generated once and never rotated (spec 0001). */
  VAPID_PUBLIC_KEY: z.string().min(1),
  VAPID_PRIVATE_KEY: z.string().min(1),
  /** A `mailto:` or `https:` URL the push services can contact. */
  /** Optional (spec 0012): enables and guards `/api/eval`. Unset, those routes answer 404. */
  EVAL_KEY: z.preprocess(
    emptyToUndefined,
    z.string().min(32, 'EVAL_KEY must be at least 32 characters').optional(),
  ),
  VAPID_SUBJECT: z
    .string()
    .regex(/^(mailto:|https:\/\/)/, 'VAPID_SUBJECT must start with mailto: or https://'),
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
