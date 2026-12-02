# Web app (`@solar/web`)

## Overview

The phone app: a React PWA installed to the Home Screen that shows live readings, a 3D panel that lights up the failed part, alert cards, and receives push notifications. Arabic (RTL) and English. Deployed as a Render static site.

## Stack

React 19, Vite 8, `vite-plugin-pwa` 2 (`injectManifest`), TypeScript 7 (strict), oxlint. Coming with later features: React Router, TanStack Query, React Three Fiber 9 + drei 10, Tailwind v4, i18next.

## Key files

| File | Owns |
|---|---|
| `src/main.tsx` | Entry, mounts `App` |
| `src/App.tsx` | Root screen (scaffold: server status) |
| `src/api.ts` | Base URL from `VITE_API_URL` |
| `src/sw.ts` | Our own service worker: precache, `push`, `notificationclick` |
| `vite.config.ts` | PWA manifest, dev proxy `/api` → `:8787` |
| `tsconfig.sw.json` | Separate types for the service worker (WebWorker lib) |

## Commands

```bash
corepack pnpm --filter @solar/web dev          # :5173, proxies /api to the server
corepack pnpm --filter @solar/web build        # tsc -b && vite build → dist/
corepack pnpm --filter @solar/web lint
```

## Conventions

- Folder by feature under `src/` (`live/`, `panel3d/`, `alerts/`, `install/`, `history/`); shared UI in `src/ui/`.
- Server data goes through TanStack Query; SSE events write into its cache. No separate global store for server data.
- Use logical Tailwind utilities (`ms`, `me`, `ps`, `pe`, `start`, `end`) and `rtl:` variants; never `ml`/`mr`/`left`/`right` for layout.
- Every user visible string goes through i18next; strings live in `packages/shared/locales/{ar,en}.json`.
- 3D panel parts are components whose glow is a pure function of fault state.

## Gotchas

- The service worker must show a notification for every push it receives (iOS revokes permission after silent pushes).
- Push works on iPhone only when installed and only after a user tap; show the push toggle only in `display-mode: standalone`.
- On SSE reconnect and on `visibilitychange`, refetch `/api/readings/latest` (no event replay).
- `sw.js` and `manifest.webmanifest` are served `no-cache` (see `render.yaml`); do not change that.
- Test push and install on the deployed HTTPS URL; local dev cannot.

## Agent skills

- [vercel-react-best-practices](../../.claude/skills/vercel-react-best-practices/): `vercel-labs/agent-skills`, React patterns
- [tanstack-query](../../.claude/skills/tanstack-query/): `tanstack-skills/tanstack-skills`, server state
- [threejs-react-three-fiber](../../.claude/skills/threejs-react-three-fiber/): `cloudai-x/threejs-skills`, 3D panel
- [tailwind-4-docs](../../.claude/skills/tailwind-4-docs/): `lombiq/tailwind-agent-skills`, styling and RTL
- [i18next-localization](../../.claude/skills/i18next-localization/): `i18next/i18next-cli`, translations
- [vite](../../.claude/skills/vite/): `antfu/skills`, Vite and PWA plugin config

## Related specs

- [0001 Stack and architecture](../../docs/specs/0001-stack-architecture/index.md) (PWA, install flow, push rules)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
