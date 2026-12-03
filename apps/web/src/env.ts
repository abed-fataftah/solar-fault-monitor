// The app's build time env, validated once at boot (root AGENTS.md, Rules).
// A missing VAPID key fails fast instead of breaking the alerts switch later.
import { z } from 'zod'

const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value)

const WebEnvSchema = z.object({
  /** The server's public URL. Empty locally: Vite proxies /api. */
  VITE_API_URL: z.preprocess(emptyToUndefined, z.url().optional()),
  /** The server's VAPID public key (spec 0005), the same as VAPID_PUBLIC_KEY. */
  VITE_VAPID_PUBLIC_KEY: z.string().min(1, 'set VITE_VAPID_PUBLIC_KEY (see apps/web/.env.example)'),
})

export type WebEnv = z.infer<typeof WebEnvSchema>

export const parseWebEnv = (source: Readonly<Record<string, unknown>>): WebEnv => {
  const parsed = WebEnvSchema.safeParse(source)
  if (parsed.success) return parsed.data
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
  throw new Error(`Invalid app environment: ${issues}`)
}

export const env: WebEnv = parseWebEnv(import.meta.env)
