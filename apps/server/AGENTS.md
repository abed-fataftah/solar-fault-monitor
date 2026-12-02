# Server (`@solar/server`)

## Overview

One Hono server on Node that receives readings from the ESP32, stores them in Neon Postgres, streams them live to the app over SSE, and sends Web Push alerts when a fault starts or clears. It also owns "board offline" detection. Exactly one instance runs on Render's free tier.

## Stack

Hono + `@hono/node-server`, TypeScript 7 (strict), tsx for dev, tsup bundles to `dist/index.js` (with `@solar/shared` inlined). Coming with later features: Drizzle + `pg` on Neon, `web-push`, `pino`, Zod.

## Key files

| File | Owns |
|---|---|
| `src/index.ts` | Process edge: reads env, starts the server, handles SIGTERM |
| `src/app.ts` | `createApp()`: routes and middleware, no I/O at import, testable with `app.request` |
| `tsup.config.ts` | Production bundle |
| `.env.example` | Every env var the server reads |

## Commands

```bash
corepack pnpm --filter @solar/server dev        # tsx watch on :8787, loads .env if present
corepack pnpm --filter @solar/server build
corepack pnpm --filter @solar/server typecheck
```

## Conventions

- Keep `createApp()` free of side effects at import; inject dependencies (db, push sender, clock) as arguments so integration tests run without a network.
- Fault transition logic (open, clear, should we push) is a pure function of (stored state, new reading); the route only loads, calls it, and writes.
- Validate every body with the shared Zod schema: wrong device key → 401, bad body → 422.
- Log structured JSON only (one object per line), read in Render's log view.

## Gotchas

- Single instance invariant: SSE clients and the offline timer live in memory. Do not add a second instance without revisiting spec 0001.
- `/api/health` must never touch the DB, so health checks do not wake Neon.
- After boot, wait one full offline window before declaring the board offline (no false alert on restart).
- Push only on transitions, inside one DB transaction; the server, not the board, stamps every time (UTC).
- Migrations use `DATABASE_URL_DIRECT`; runtime uses the pooled `DATABASE_URL`.

## Agent skills

- [hono](../../.claude/skills/hono/): `honojs/skills`, routing, `streamSSE`, validator, testing
- [neon-drizzle](../../.claude/skills/neon-drizzle/): `neondatabase/ai-rules`, schema and migrations
- [neon-postgres](../../.claude/skills/neon-postgres/): `neondatabase/agent-skills`, pooled vs direct, idle suspend

## Related specs

- [0001 Stack and architecture](../../docs/specs/0001-stack-architecture/index.md) (runtime rules, API shape)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
