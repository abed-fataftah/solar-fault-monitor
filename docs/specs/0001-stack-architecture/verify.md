# Verify: Stack & architecture (scaffold) · spec 0001 · updated 2026-12-02
_Spec 0001 has no numbered acceptance criteria, so these steps come from the scope's "Done when" (DW) and the spec's runtime rules (RR). `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [ ] `corepack pnpm install --frozen-lockfile` at the repo root → installs with no lockfile changes → DW-1
- [ ] `corepack pnpm typecheck` → `packages/shared`, `apps/server` and `apps/web` all pass → DW-1
- [ ] `corepack pnpm build` → `apps/server/dist/index.js` and `apps/web/dist/` (with `sw.js` and `manifest.webmanifest`) are produced → DW-1
- [ ] `corepack pnpm dev`, then `curl localhost:5173/api/health` → `{"status":"ok","service":"solar-server",...}` through the Vite proxy (server on port 8787) → DW-1
- [ ] `curl -i -H "Origin: <APP_ORIGIN>" <server URL>/api/health` → `access-control-allow-origin` equals `APP_ORIGIN`; any other origin gets no such header → RR CORS
- [ ] `/api/health` answers while Neon is idle and never opens a DB connection (no DB code exists yet; recheck after feature 3) → RR Health

## Deploy (Render)
- [ ] Blueprint `render.yaml` syncs and creates `solar-server` and `solar-web` with no errors → DW-2
- [ ] `https://<solar-server>.onrender.com/api/health` returns 200 with the JSON above → DW-2
- [ ] `https://<solar-web>.onrender.com/` loads and shows "Server online" (after `VITE_API_URL` and `APP_ORIGIN` are set and both services redeploy) → DW-2
- [ ] `curl -I https://<solar-web>.onrender.com/sw.js` and `/manifest.webmanifest` → `Cache-Control: no-cache` → RR Service worker updates
- [ ] `https://<solar-web>.onrender.com/some/deep/path` → serves the app (rewrite to `index.html`), not a 404 → spec App build row

## UI / manual
- [ ] Android Chrome on the deployed site → the install prompt (or menu "Install app") is offered; the installed app opens standalone with the solar icon → spec PWA row
- [ ] iPhone Safari → Share, Add to Home Screen → icon and "Solar" title appear; the app opens without the browser bar → spec Install flow row

## Acceptance criteria coverage
- DW-1 (empty app and server run locally) · covered by the Commands steps
- DW-2 (both deploy to a public HTTPS address) · covered by the Deploy steps
- Value sourcing rows (reading timestamp, push language, device key, VAPID keys) have no code yet; they are verified with features 3, 5 and 6.
