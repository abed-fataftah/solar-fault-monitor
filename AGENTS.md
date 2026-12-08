# Solar Panel Fault Monitor

## Stack

Decided in [spec 0001](docs/specs/0001-stack-architecture/index.md). pnpm monorepo; each workspace documents its own stack (see Context files).

- **Language / Runtime**: TypeScript (strict) on Node 24 LTS (`.nvmrc`, `engines`); C++ (Arduino) on the boards
- **Server**: Hono on Node, Drizzle + Neon Postgres, SSE live stream, VAPID Web Push, on a Render free web service
- **App**: React 19 + Vite 8 PWA, React Three Fiber, TanStack Query, Tailwind v4, i18next (Arabic + English), on a Render static site
- **Boards**: Arduino Uno (sensors, fault logic, LED, LCD) → serial → ESP32 (WiFi, HTTPS POST), built with PlatformIO
- **Package manager**: pnpm 10 via corepack (`packageManager` field); deploy config in `render.yaml`

## Build approach

**Tracer Bullet**: get one fault working end to end, from the sensor to the phone notification, first; then thicken each part.

## Commands

```bash
corepack pnpm install          # install all workspaces
corepack pnpm dev              # server (:8787) + app (:5173, proxies /api)
corepack pnpm build            # server bundle + static app
corepack pnpm typecheck        # all workspaces
corepack pnpm test             # Vitest in every workspace
corepack pnpm check            # lint + format check + typecheck (what pre-commit runs)
corepack pnpm fake-board       # post a scripted overheat to the local server, no hardware needed
corepack pnpm eval             # fault detection evaluation (spec 0012)
cd firmware/uno && pio run -t upload     # flash a board (same in firmware/esp32); see firmware/AGENTS.md
```

## Specs

Stored in `docs/specs/NNNN-title/` (`index.md`, `rationale.md`, `verify.md`). Scope lives in `docs/scope/scope.md`.

## Rules

- **Functional style**: pure functions by default, side effects (DB, push, SSE, timers, serial) pushed to the edges and kept explicit. Plain functions over classes; compose, do not inherit.
- **Immutable data**: `const` and `readonly`, never mutate in place. Module level variables are constants, except the server's single instance state the spec requires (SSE client set, offline timer), kept in one edge module each.
- **Strict TypeScript**: `strict` everywhere, no `any`, exhaustive `switch` on fault types (`never` check). Zod schemas in `packages/shared` are the single source of shared types (`z.infer`).
- **Folder by feature**: colocate each feature (`server/src/readings/`, `web/src/alerts/`, `web/src/panel3d/`), not by layer.
- **Errors**: validate with Zod at every edge (HTTP body, env, serial line). Expected failures return a typed result (`{ ok: true, value } | { ok: false, error }`), not a throw; one central Hono `onError` handles the rest. A bad reading never crashes the process.
- **Env validated at startup**: a Zod schema parses `process.env` (and `import.meta.env` in the app) at boot and fails fast with a clear message.
- **Named exports only**; default exports only where a tool demands them (`vite.config.ts`, `tsup.config.ts`).
- **No secrets in git**: only `.env.example` and `secrets.example.h` are committed.
- **Conventional commits**: `feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`.

## Tooling

Chosen by `/audit`, installed by `/develop tooling`:
- **Lint / format**: oxlint (all TS workspaces) + Prettier.
- **Pre-commit**: lint + format check + typecheck on every commit.
- **Tests**: Vitest, unit (fault logic, Zod schemas, pure helpers) + integration (Hono routes via `app.request`). Required for Beta features (6, 9, 10); firmware is proven by `/check verify` on the real board.
- **CI**: GitHub Actions on push runs lint, typecheck, test, and both `pio run` builds.

## Git

- integration: on
- branch prefix: feat/
- commit: per-milestone

## Agent skills

- [hono](.claude/skills/hono/): `honojs/skills`, server routes, middleware, SSE, validation, testing
- [neon-postgres](.claude/skills/neon-postgres/): `neondatabase/agent-skills`, Neon connections, pooled vs direct, branching
- [neon-drizzle](.claude/skills/neon-drizzle/): `neondatabase/ai-rules`, Drizzle schema and migrations on Neon
- [render-deploy](.claude/skills/render-deploy/): `render-oss/skills`, `render.yaml` Blueprint and deploys
- [vercel-react-best-practices](.claude/skills/vercel-react-best-practices/): `vercel-labs/agent-skills`, React performance
- [tanstack-query](.claude/skills/tanstack-query/): `tanstack-skills/tanstack-skills`, server state and SSE cache writes in the app
- [threejs-react-three-fiber](.claude/skills/threejs-react-three-fiber/): `cloudai-x/threejs-skills`, the 3D panel scene
- [tailwind-4-docs](.claude/skills/tailwind-4-docs/): `lombiq/tailwind-agent-skills`, Tailwind v4 utilities, RTL variants
- [i18next-localization](.claude/skills/i18next-localization/): `i18next/i18next-cli`, Arabic and English strings
- [vite](.claude/skills/vite/): `antfu/skills`, Vite 8 config and plugins
- [pnpm](.claude/skills/pnpm/): `antfu/skills`, workspaces and filters
- [build-platformio](.claude/skills/build-platformio/): `leokemp223/embed-ai-tool`, PlatformIO builds for both boards
- [esp32-firmware-engineer](.claude/skills/esp32-firmware-engineer/): `adamlipecz/esp32-firmware-engineer-skill`, ESP32 WiFi, TLS, serial

MCP servers: neon (connected), render (recommended, `https://mcp.render.com/mcp`)

## Context files

- [apps/server/AGENTS.md](apps/server/AGENTS.md) (Hono API: readings, SSE, push, offline detection)
- [apps/web/AGENTS.md](apps/web/AGENTS.md) (React PWA: live view, 3D panel, alerts, install flow)
- [packages/shared/AGENTS.md](packages/shared/AGENTS.md) (Zod schemas, types, routes, locale strings shared by app and server)
- [firmware/AGENTS.md](firmware/AGENTS.md) (Uno and ESP32 sketches: wiring, flashing, board rules)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
