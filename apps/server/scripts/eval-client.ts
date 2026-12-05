// The HTTP edge both evaluation scripts share (spec 0012, AC-12, AC-13):
// EVAL_URL and EVAL_KEY from apps/server/.env, JSON in and out.
import { z } from 'zod'

const EnvSchema = z.object({
  EVAL_URL: z.url().default('http://localhost:8787'),
  EVAL_KEY: z.string().min(32, 'EVAL_KEY must be at least 32 characters (apps/server/.env)'),
})

export type EvalEnv = z.infer<typeof EnvSchema>

export const readEvalEnv = (source: Readonly<Record<string, string | undefined>>): EvalEnv => {
  const parsed = EnvSchema.safeParse(source)
  if (parsed.success) return parsed.data
  const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
  throw new Error(`eval: invalid environment, see apps/server/.env.example (${issues})`)
}

export type Answer = { readonly status: number; readonly body: unknown }

export type EvalClient = {
  readonly url: string
  readonly call: (method: 'GET' | 'POST', path: string, body?: unknown) => Promise<Answer>
}

export const createEvalClient = (env: EvalEnv): EvalClient => ({
  url: env.EVAL_URL,
  call: async (method, path, body) => {
    const res = await fetch(`${env.EVAL_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Eval-Key': env.EVAL_KEY },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // Render's free server can take up to a minute to wake.
      signal: AbortSignal.timeout(90_000),
    })
    const text = await res.text()
    const parsed: unknown = (() => {
      try {
        return text === '' ? null : (JSON.parse(text) as unknown)
      } catch {
        return text
      }
    })()
    return { status: res.status, body: parsed }
  },
})

/** Parses an answer the scripts expect to succeed, or throws a readable error. */
export const expectOk = <T>(answer: Answer, schema: z.ZodType<T>, what: string): T => {
  if (answer.status < 200 || answer.status > 299) {
    throw new Error(`${what} answered ${answer.status}: ${JSON.stringify(answer.body)}`)
  }
  return schema.parse(answer.body)
}
