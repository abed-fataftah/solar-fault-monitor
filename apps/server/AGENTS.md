# Server (`@solar/server`)

## Overview

One Hono server on Node that receives readings from the ESP32, stores them in Neon Postgres, streams them live to the app over SSE, and sends Web Push alerts when a fault starts or clears. It also owns "board offline" detection. Exactly one instance runs on Render's free tier.

## Stack

Hono + `@hono/node-server`, TypeScript 7 (strict), tsx for dev, tsup bundles to `dist/index.js` (with `@solar/shared` inlined). Drizzle + `pg` on Neon, `web-push` (VAPID), Zod, Vitest. Logs come from our own `src/log.ts` (no logging library).

## Key files

| File | Owns |
|---|---|
| `src/index.ts` | Process edge: reads env, starts the server, handles SIGTERM |
| `src/app.ts` | `createApp()`: routes and middleware, no I/O at import, testable with `app.request` |
| `src/env.ts` | Zod schema for `process.env`, parsed at boot |
| `src/log.ts` | Structured JSON logger, one object per line |
| `src/db/schema.ts`, `drizzle/` | Drizzle schema and the generated SQL migrations |
| `src/readings/` | `POST /api/readings`, the device key check, the store, and `transitions.ts` (pure fault open and clear plan) |
| `src/push/` | Web Push: subscribe and unsubscribe routes, `dispatch` with retry and cleanup, `text.ts` (Arabic and English push text) |
| `src/faults/` | Fault list and `GET /api/faults/:id` |
| `src/live/` | SSE hub (the one in memory client set) and `/api/stream` |
| `src/offline/` | Board offline timer (the one in memory timer) |
| `src/limits/`, `src/charts/`, `src/eval/` | Limits set from the app, reading series, and the fault detection evaluation |
| `src/readings/memory-store.ts`, `src/testing.ts` | In memory store and helpers for route tests without a network |
| `scripts/fake-board.ts` | Fake board: posts scripted readings (overheat by default, `--scenario`, `--loop`) |
| `scripts/eval.ts`, `scripts/eval-report.ts` | Evaluation runner and report |
| `tsup.config.ts` | Production bundle |
| `.env.example` | Every env var the server reads |

## Commands

```bash
corepack pnpm --filter @solar/server dev        # tsx watch on :8787, loads .env if present
corepack pnpm --filter @solar/server build
corepack pnpm --filter @solar/server typecheck
corepack pnpm --filter @solar/server test       # Vitest; *.db.test.ts run only with DATABASE_URL_DIRECT set
corepack pnpm --filter @solar/server db:generate   # drizzle-kit: new migration from src/db/schema.ts
corepack pnpm --filter @solar/server db:migrate    # apply migrations (uses DATABASE_URL_DIRECT)
corepack pnpm fake-board                        # from the root: post a scripted overheat to FAKE_BOARD_URL (default :8787)
corepack pnpm eval                              # from the root: the fault detection evaluation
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
- The `*.db.test.ts` suites write to the shared Neon dev branch and clean up after themselves; never point them at production.
- A push only goes out if a phone subscribed through the deployed HTTPS site, so the local dev database usually has no subscribers.

## Agent skills

- [hono](../../.claude/skills/hono/): `honojs/skills`, routing, `streamSSE`, validator, testing
- [neon-drizzle](../../.claude/skills/neon-drizzle/): `neondatabase/ai-rules`, schema and migrations
- [neon-postgres](../../.claude/skills/neon-postgres/): `neondatabase/agent-skills`, pooled vs direct, idle suspend

## Related specs

- [0001 Stack and architecture](../../docs/specs/0001-stack-architecture/index.md) (runtime rules, API shape)
- [0002 Data model and message format](../../docs/specs/0002-data-model-message-format/index.md) (tables, POST body, bounds)
- [0005 Overheat alert, end to end](../../docs/specs/0005-overheat-alert-end-to-end/index.md) (readings route, fault transitions, Web Push, fake board)
- [0008 Low output, shading and offline](../../docs/specs/0008-low-output-shading-offline/index.md), [0012 Evaluation](../../docs/specs/0012-fault-detection-evaluation/index.md), [0013 Charts](../../docs/specs/0013-reading-charts/index.md), [0014 Adjustable limits](../../docs/specs/0014-adjustable-limits/index.md)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
