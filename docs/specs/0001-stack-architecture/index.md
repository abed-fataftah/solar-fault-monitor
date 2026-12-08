# 0001. Stack and architecture for the solar panel fault monitor

**Date**: 2026-12-02
**Status**: In Progress

## Summary

One small TypeScript server on Render's free tier takes readings from the ESP32, saves them in a Neon Postgres database, streams them live to the phone, and sends real push notifications. The phone app is a React web app installed to the Home Screen (a PWA, an installable web app), with a 3D panel built in React Three Fiber. Everything lives in one repo so the app, the server, and both board sketches share a single message format. It was chosen to run free, be simple to hand over, and get one fault from sensor to phone working end to end first.

## Decision

**Chosen option**: Option 1: One TypeScript server plus a hosted Postgres plus a static PWA

Build a single Hono server (Node, TypeScript) on Render's free web service, backed by Neon Postgres through Drizzle, serving a React 19 + Vite 8 PWA from a Render static site. The ESP32 sends readings over HTTPS POST, the app receives them live over SSE (server sent events, a one way stream from server to browser), and alerts go out as standard VAPID Web Push.

**Implementation skills**: `hono` (`honojs/skills`, `.claude/skills/hono/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`) · `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `render-deploy` (`render-oss/skills`, `.claude/skills/render-deploy/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.claude/skills/vercel-react-best-practices/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `threejs-react-three-fiber` (`cloudai-x/threejs-skills`, `.claude/skills/threejs-react-three-fiber/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.claude/skills/tailwind-4-docs/`) · `build-platformio` (`leokemp223/embed-ai-tool`, `.claude/skills/build-platformio/`) · `esp32-firmware-engineer` (`adamlipecz/esp32-firmware-engineer-skill`, `.claude/skills/esp32-firmware-engineer/`) · `pnpm` (`antfu/skills`, `.claude/skills/pnpm/`) · `vite` (`antfu/skills`, `.claude/skills/vite/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`)

## Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Architecture pattern | One monolith server, one static app, two board sketches | One board, one developer, two to three weeks: nothing justifies more than one deployable server. |
| Language | TypeScript everywhere (app, server, shared package); C++ (Arduino) on the boards | The reading and fault types are written once and checked on both sides. |
| Runtime | Node 24 LTS, pinned in `.nvmrc` and `engines` | A long term support release that Render runs natively. Runner up: Node 26 LTS once Render lists it. |
| Repo layout | One repo, pnpm workspaces: `apps/web`, `apps/server`, `packages/shared`, `firmware/uno`, `firmware/esp32` | One clone to hand over, and shared types cannot drift. |
| Server framework | Hono on `@hono/node-server` | Small and TypeScript first, with a built in SSE helper (`streamSSE`) and a Zod validator middleware. |
| Validation and shared types | Zod schemas in `packages/shared` | One schema checks the ESP32 post and API input, and gives the app its types. |
| Primary DB | Neon Postgres (free tier) | Plain relational Postgres that scales to zero and wakes on demand, with no 30 day expiry. |
| DB access | Drizzle ORM with the `node-postgres` (`pg`) driver on Neon's pooled connection string; `drizzle-kit` migrations | Typed schema and generated SQL migrations. The `pg` driver suits a long running server better than the serverless HTTP driver. Write SQL directly for chart aggregations. |
| Board to server | ESP32 HTTPS POST of one JSON reading every few seconds (`HTTPClient` + `WiFiClientSecure`, `ArduinoJson` v7) | Simplest firmware and no broker vendor, and each post keeps the free server awake. |
| Board TLS | ESP32 core certificate bundle (`setCACertBundle`, bundle embedded via PlatformIO), not `setInsecure`; the ESP32 syncs its clock over SNTP (`configTime`) at boot before the first HTTPS call | Real certificate checking that survives Render rotating certificates. Certificate validity checks need the real time, so SNTP is required for TLS only; the server stays the time authority for readings. Runner up: `setInsecure()` only for the very first tracer bullet, removed before demo day. |
| Board auth | Secret device key in an `X-Device-Key` header over HTTPS | Stops strangers posting fake faults; minutes to build. |
| Live updates to app | SSE at `GET /api/stream` via Hono `streamSSE`, fanned out from server memory | The phone only listens; browsers reconnect SSE on their own. |
| Push notifications | Standard Web Push with VAPID keys, npm `web-push` from the server | No extra vendor; works on iOS 16.4+ Home Screen apps and Android Chrome. |
| Fault detection | Uno decides board faults against its limits and sends the fault state with every reading; the server trusts it, records fault start and clear, pushes, and owns "board offline" | The LED and LCD stay instant without WiFi. Feature 13 (adjustable limits) may revisit this. |
| Offline detection | An in process timer on the server compares now with the board's last reading time (kept in the DB so a restart recovers it) | One server instance, so no job queue is needed. |
| App framework | React 19 + Vite 8, TypeScript | The largest ecosystem for 3D, PWA, RTL and i18n; builds to a plain static site. |
| Routing | React Router (declarative mode) | Few screens (live, 3D, history, charts, limits, install); boring and well known. Runner up: TanStack Router. |
| PWA | `vite-plugin-pwa` 2.x in `injectManifest` mode, manifest `display: "standalone"` | `injectManifest` lets us write our own service worker `push` and `notificationclick` handlers, which push needs. |
| Install flow | Guided install screen: iPhone Safari shows the Share then "Add to Home Screen" steps; Android uses the native install prompt; the push toggle appears only when running installed (`display-mode: standalone`) and subscribes on a tap | iPhone push only works installed and only after a user tap. |
| 3D | React Three Fiber + drei on three.js | Each panel part is a component whose glow follows fault state; drei gives touch rotation and HTML labels. |
| Server data in app | TanStack Query; SSE events write into its cache | One place for live and fetched data, with loading and error states built in. |
| Styling | Tailwind CSS v4 with logical utilities (`ms`, `me`, `ps`, `pe`) and `rtl:` variants | Arabic right to left without duplicate styles. The look itself is spec work for feature 4. |
| i18n | i18next + react-i18next; the same JSON message files are read by the server for push text | One source of Arabic and English strings for screens and notifications. |
| Server hosting | Render free web service, auto deploy from GitHub `main` | Free HTTPS and Git deploys. Sleeps after 15 minutes without traffic, which the board's posts prevent while it runs. |
| App hosting | Render free static site, auto deploy from GitHub `main` | Served from a CDN and never sleeps, so the app opens instantly even while the server wakes. |
| Sleep handling | Accept it: the app shows a "connecting" state until the first SSE event or API reply | Stays free; offline alerts fire within about a minute, long before the server would sleep. |
| Observability | Structured JSON logs with `pino` on the server (read in Render's log view); `Serial` prints on both boards | Enough to debug one board on demo day, with no extra vendor. |
| Firmware toolchain | PlatformIO (VS Code), one `platformio.ini` per board with pinned libraries | Reproducible builds and flashing from the terminal for whoever takes over. |
| Source control and CI | GitHub repo; Render builds on push to `main`; no CI gate yet | Lint, format and tests are feature 2's decision. |
| Deploy config | One `render.yaml` (Render Blueprint) holding both services; pnpm pinned with the `packageManager` field (corepack) | Both services rebuild from one file a new owner can read. |
| Server build | tsup bundles `apps/server` (including `packages/shared`) to one JS file; start with `node dist/index.js` | No TypeScript runtime in production; the shared package needs no separate build. |
| App build | Vite reads `packages/shared` as source; static publish dir `apps/web/dist`; rewrite `/*` to `/index.html`; `Cache-Control: no-cache` on `/sw.js` and `/manifest.webmanifest` | React Router needs the rewrite; installed phones must never cache an old service worker. |
| Migrations | `drizzle-kit` migrations run in Render's pre deploy command against `DATABASE_URL_DIRECT` (Neon's direct, unpooled URL) | Migrations need a direct connection; running them on deploy keeps the DB in step with the code. |
| Local dev | A Neon dev branch for the local DB, `.env.example` files committed, `pnpm dev` runs server and app together; phone and push testing happens on the deployed URL | No local Postgres to install; phones need public HTTPS for push. |
| Pinned versions | React 19, React Three Fiber 9, drei 10, Vite 8, vite-plugin-pwa 2; check the vite-plugin-pwa peer range for Vite 8 at scaffold | React Three Fiber 9 is the line that supports React 19. |
| Auth (app users) | None: anyone with the link can open the app and subscribe | Login is deferred in scope; the data is only panel readings. A simple admin key guards write endpoints (limits) when feature 13 adds them. |

**System shape** (how a fault travels):

```
Uno (sensors, limits, LED, LCD)
  └─ serial ─▶ ESP32 (WiFi only)
                └─ HTTPS POST /api/readings + X-Device-Key ─▶ Hono server (Render)
                                                                ├─ Drizzle ─▶ Neon Postgres
                                                                ├─ SSE /api/stream ─▶ PWA (Render static site)
                                                                └─ web-push ─▶ Apple/Google push ─▶ service worker ─▶ notification
```

**API shape** (the routes this stack implies; exact payloads belong to spec for feature 3):

| Route | Method | Who calls it | Auth | Purpose |
|---|---|---|---|---|
| `/api/readings` | POST | ESP32 | `X-Device-Key` | Store a reading plus fault state; open or clear faults; fan out over SSE; send push on change |
| `/api/stream` | GET (SSE) | App | none | Live readings, fault changes, and board online or offline |
| `/api/readings/latest` | GET | App | none | First paint before the first SSE event |
| `/api/push/subscribe` | POST | App | none | Save a push subscription with its language |
| `/api/push/unsubscribe` | POST | App | none | Remove a subscription |
| `/api/health` | GET | Render | none | Health check |

**Value sourcing** (values the stack itself must produce):

| Value | Source |
|---|---|
| Reading timestamp | Server receive time (`now()` at `POST /api/readings`), stored as `timestamptz` UTC. The boards have no real clock, so the server is the time authority. |
| Time shown on phone | Derived from the UTC timestamp in the device's own timezone (`Intl.DateTimeFormat`). |
| Board fault state | Sent by the Uno in each reading (format decided in spec for feature 3). |
| Board offline | Derived on the server: now minus last reading time is greater than the offline limit (value decided in spec for feature 9). |
| Push text language | The `locale` saved with each push subscription, taken from the app's current language at subscribe time. |
| Device key | `DEVICE_KEY` env var on the server and the same value in the ESP32's untracked secrets header. |
| VAPID keys | Generated once with `web-push generate-vapid-keys`, stored as env vars; the public key is also given to the app at build time. |

**Configuration required**:
- `DATABASE_URL`: Neon pooled connection string with `sslmode=require` (server runtime)
- `DATABASE_URL_DIRECT`: Neon direct (unpooled) connection string (migrations only)
- `DEVICE_KEY`: shared secret the ESP32 sends in `X-Device-Key` (server, and `firmware/esp32/include/secrets.h`, git ignored)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` contact): Web Push signing (server)
- `APP_ORIGIN`: the static site URL, the only origin allowed by CORS (server)
- `VITE_API_URL`: the server's public URL (app build)
- Note: `APP_ORIGIN` and `VITE_API_URL` point at each other's Render URLs, so set them after the first deploy of both services, then redeploy once.
- `VITE_VAPID_PUBLIC_KEY`: the public VAPID key (app build)
- `WIFI_SSID`, `WIFI_PASSWORD`, `API_URL`: in `firmware/esp32/include/secrets.h`, git ignored, with a committed `secrets.example.h`

**Key invariants**:
- Exactly one server instance runs. SSE fan out and the offline timer live in its memory; scaling to two instances requires revisiting this spec.
- Every reading and fault time is stored in UTC and assigned by the server.
- `POST /api/readings` rejects any request without the correct `X-Device-Key` (401) and any body that fails the shared Zod schema (422).
- No secret (device key, VAPID private key, WiFi password, DB URL) is committed to the repo.
- The service worker always shows a notification for every push it receives (iOS revokes push permission from apps that receive silent pushes).

**Runtime rules** (how the pieces behave; exact numbers for limits and intervals belong to specs for features 3 and 9):
- **Database pool**: `pg` pool with `idleTimeoutMillis` about 30 s, `connectionTimeoutMillis` about 10 s, and a `pool.on('error')` handler that logs and never crashes the process (Neon suspends idle compute and drops connections).
- **CORS**: Hono `cors({ origin: APP_ORIGIN })` on `/api/*`. The ESP32 route needs no preflight (it is not a browser).
- **Health**: `/api/health` returns 200 without touching the DB, so health checks never wake Neon; it is Render's health check path.
- **ESP32 posting**: the first post after boot uses a long timeout (about 65 s, the server may be cold); later posts about 10 s. On failure keep only the latest reading and send it next time; never block reading the Uno's serial line. On 401 or 422 log over `Serial` and drop that reading.
- **Push on transitions only**: on each reading the server compares the board's fault state with the stored open fault inside one DB transaction. A push is sent only when a fault starts (none to fault) or clears (fault to none, a "back to normal" notice); repeated readings with the same state send nothing.
- **Push payload**: `{ title, body, tag, url }` in the subscription's language; `tag` is the fault type so a newer notice replaces an older one; `url` is the screen the notification click opens (the alert card). Sent with urgency `high` and a TTL of 1 hour.
- **Subscriptions**: upsert on `endpoint`; delete a subscription when the push service answers 404 or 410; at most 50 stored (oldest dropped). On every app open the installed app checks its subscription again and posts it to the server.
- **SSE**: a named `ping` event after 20 s with no other event (spec 0006; it was a heartbeat comment, which EventSource cannot see, so the app could not notice a silent drop); no event replay. On reconnect, and when the app becomes visible again (`visibilitychange`), the app refetches `/api/readings/latest`. Alerts always travel by push, because iOS suspends the stream in the background.
- **Offline after restart**: after boot the server waits one full offline window before it may declare the board offline, so a restart never sends a false alert.
- **Service worker updates**: `registerType: 'autoUpdate'` with `clientsClaim` and `skipWaiting`, so installed phones pick up new versions.
- **Push text**: Arabic and English strings live in `packages/shared/locales/{ar,en}.json`, read by the app (i18next) and the server (push text).
- **VAPID keys are never rotated**: rotating invalidates every existing subscription.

**Security model**: Readings and faults are readable by anyone with the app link (accepted for the demo; login is deferred). Only the board can write readings (device key over HTTPS). CORS allows only `APP_ORIGIN`. No personal data is stored besides push subscription endpoints. Limit changes (feature 13) will require an admin key.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Consequences

**Positive**:
- Zero hosting cost, and one vendor (Render) plus one database (Neon) to hand over.
- One language and one schema package from the server to the app; the message format cannot silently drift.
- The board keeps working (LED, LCD) with no WiFi, because fault logic stays on the Uno.

**Negative / tradeoffs**:
- With the board off for 15 minutes, the server sleeps; the next app open waits about a minute in a "connecting" state, and no push can be sent while it sleeps (no board means no new faults, so this is acceptable).
- A single instance with state in memory cannot scale out without a rework (fine for one board).
- No "board offline" alert can fire while the server is asleep or restarting; it fires only if the board stops while the server is awake (the normal demo case: unplugging the board).
- The open subscribe endpoint lets anyone with the link register for push; the 50 subscription cap limits the damage.
- Changing limits means reflashing the Uno until feature 13 decides how limits reach the board.
- iPhone users must install to the Home Screen before push works; the guided screen reduces but cannot remove that step.
- Neon free and Render free limits can change; their current numbers for Neon were not verified when this spec was written.
- Anyone with the link can see live readings until login is added.

**Neutral**:
- The ESP32 must follow a certificate bundle rather than one pinned certificate.
- `injectManifest` means we write and maintain our own service worker file.

## Follow-up

- [ ] Scaffold sub task for feature 1 (run by `/develop`): workspaces, empty Hono server with `/api/health`, empty PWA, both deployed to public HTTPS on Render (the scope's "Done when").
- [ ] Step zero of the scaffold: create the GitHub repo (this folder is not a git repo yet); Render auto deploy needs it.
- [ ] Verify Neon's current free tier limits (storage, compute hours) before choosing reading retention in feature 3.
- [ ] Data model and message format (feature 3) decides the reading payload, posting interval, and retention; this spec only fixes the transport.
- [ ] Feature 2 (`/audit`) records this stack, the flashing steps for each board, and lint, format and test tooling (Vitest suggested) in root `AGENTS.md`.
- [ ] Feature 13 revisits where fault limits live (Uno versus server) and adds an admin key for write endpoints.
- [ ] Connect the official Neon MCP (`https://mcp.neon.tech/mcp`) and Render MCP (`https://mcp.render.com/mcp`) in your MCP settings (for example `claude mcp add`); the agent can then inspect the real database, logs and deploys.
- [ ] Root `AGENTS.md` `## Agent skills` should list the 13 installed skills (backend, frontend and tooling ones project wide; the two firmware skills in a nested `firmware/AGENTS.md`) and the Neon and Render MCP servers. The two firmware skills are community made with few installs: review them before trusting their advice. `/audit` (feature 2) writes this.
- [ ] Before demo day, test push on a real iPhone (iOS 16.4 or later, installed to Home Screen) and a real Android phone.
