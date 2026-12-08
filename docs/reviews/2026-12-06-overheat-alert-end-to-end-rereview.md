# Re-review, feat/adjustable-limits (feature 6, spec 0005), 2026-12-06

**Reviewed by**: Sonnet 5.5 (author model not stated)
**Scope**: 19 files, `git diff b3d6ff3~1 HEAD -- apps packages`, branch vs main (narrowed to the overheat alert path)
**Verdict**: Approve with nits

## Summary
The two fix commits close nine of the ten earlier findings, and the new code is correct. The body limit is scoped to the push routes only, the new string limits work, extracting `bootPush` did not change behavior, and the click handler never skips navigation. The Major from the first review is only partly closed: the DB suite now reports a skip honestly, but it still runs nowhere in CI and the `23505` retry is still never forced. That is now a Minor. I ran `corepack pnpm check` and `corepack pnpm test`: both pass (server 221 passed and 1 skipped, web 222, shared 117).

## Status of the earlier findings

| Earlier finding | Status | Evidence |
|---|---|---|
| Major: DB suite passes while testing nothing, never runs in CI | Partly resolved | `store.db.test.ts` now uses `skip(reason, ...)` per case, so a collision shows as skipped, and only the type the case opens counts (`collides('overheat')` and so on). `afterAll` reopens an `offline` fault that the suite's readings cleared. Still open: `.github/workflows/ci.yml` has no `DATABASE_URL_DIRECT`, so the suite is skipped in CI, and no case forces the `23505` retry. |
| Minor: failed re-post flips switch to off | Resolved | `checkOnOpen` in `push-subscription.ts:73`: only a failed browser read gives `off`; `save` failure is swallowed. Tests in `alerts.test.ts` cover it. |
| Minor: service worker has no tests | Mostly resolved | `notificationFor` is extracted to `sw-notification.ts` with 7 tests (valid, Arabic, no data, bad JSON, missing field, wrong url, unknown type). The `notificationclick` flow and `use-alerts.ts` hook wiring are still untested (see Minor below). |
| Minor: push routes have no body limit | Resolved | `PUSH_BODY_LIMIT` 4 KB via `.use(bodyLimit(...))` in `push/routes.ts`; `.max()` on endpoint (2048) and keys (256) in `api.ts`. Tests for 413 on all three routes and 422 for long strings. |
| Minor: huge fault id gives 500 | Resolved | `FaultIdParamSchema` has `.max(Number.MAX_SAFE_INTEGER)`; test for `99999999999999999999` and `1e30` gives 422. Note it answers 422, like `abc` and `0`, not 404. That is consistent, and the app shows an error for 422, so I treat it as fine. |
| Minor: push bookkeeping causes duplicate sends and lost `push_sent_at` | Resolved | `guarded()` wraps `markSent` and `deleteSubscription` so they never change the send outcome; `markOnce` sets `marked` only after the write. Tests: "sets push_sent_at on a later accepted send when the first write failed", "does not retry a gone subscriber when deleting it fails". |
| Minor: boot push untested | Resolved | `push/boot-push.ts` plus `boot-push.test.ts` (window, 2 minute fault, older fault, cleared, already pushed, store failure). `index.ts` now only calls it. |
| Nit: `receivedAt` race | Resolved | Comment added in `readings/routes.ts:24`. |
| Nit: click focuses `windows[0]`, no fallback | Resolved | Prefers a visible window, falls back to `openWindow` (see new notes below). |
| Nit: fake board constants copied | Resolved | Uses `BOARD_DEFAULT_LIMITS.ot` and `OVERHEAT_CLEAR_GAP_C` from shared, which a drift test holds equal to `limits.h`. |
| Nit: misplaced env comment | Resolved | Comment now sits above `VAPID_SUBJECT`. |

## Answers to the specific questions
- **Body limit scope**: `.use()` is called on the `new Hono()` inside `pushRoutes`, which `app.ts:64` mounts at `/api/push`. Hono scopes a sub app's middleware to its mount path, so `/api/readings`, `/api/faults`, `/api/limits`, `/api/eval` and the live routes are not touched. The `413` test covers all three push routes.
- **`.max()` on `z.url()`**: In Zod 4 `z.url()` is a string schema, so `.max()` is a length check and applies before the `refine`. The 422 tests prove it.
- **notificationclick fallback**: A navigation always happens. If a window exists and `focus()` succeeds, it gets the navigate message and the handler returns. Otherwise `openWindow(url)` runs, once. See the Minor about a second window.
- **bootPush extraction**: Same logic, same window constant, same log text. `store` is narrowed to `Pick<Store, 'faultsAwaitingPush'>`, which is fine. It still never throws.

## Minor
### 🟡 The real Drizzle store is still verified nowhere in CI, `apps/server/src/readings/store.db.test.ts:1`
**Problem**: CI (`.github/workflows/ci.yml`) has no `DATABASE_URL_DIRECT`, so the whole suite is skipped there. No case forces the `23505` retry in `ingestOnce`: the AC-6 case is serialized by the row lock and never reaches it.
**Why it matters**: All route tests use `memory-store.ts`, a second implementation. The lock, the clear path and the retry exist only in the Drizzle store, so a regression there ships on a green CI. The skip is honest now, but a skip in CI is still no proof.
**Suggested fix**: Add a CI job (or a scheduled one) that sets a Neon branch URL from a secret. Add one case with a db wrapper that throws `23505` once on the first fault insert, to prove the retry.

### 🟡 The `notificationclick` handler and `useAlerts` wiring have no test, `apps/web/src/sw.ts:32`
**Problem**: `focusAndNavigate` and the choice "visible window, else first window, else open a new one" are inline in `sw.ts`, so the Node only Vitest cannot reach them.
**Why it matters**: This is new branching logic from this fix. It is small and I traced it as correct, but it is the same shape of gap that the earlier review raised for the push handler, which was fixed by extracting a pure function.
**Suggested fix**: Extract a pure `pickWindow(windows)` and a `onNotificationClick({ matchAll, openWindow })` that takes the clients API as an argument, then test the visible, hidden, focus failure and no window cases.

### 🟡 A failed `postMessage` or a refused `focus()` on one window can open a second window, `apps/web/src/sw.ts:33`
**Problem**: `focusAndNavigate` returns false on any throw, and the caller then opens a new window even though an app window is already open (for example `focus()` rejected on a hidden window while another window exists, or a throw inside `postMessage`).
**Why it matters**: The owner could end up with two app windows. It is rare and still better than doing nothing, so this is Minor. It never skips navigation.
**Suggested fix**: Try the remaining windows in turn before opening a new one, or open a new window only when no window exists and the focus failed on all of them.

## Nits
- ⚪ `apps/server/src/readings/store.db.test.ts:75`, `afterAll` reopens the cleared fault with a plain update; if another open fault of the same type exists by then, the unique open fault index rejects it and the `pool.end()` below never runs. A `try/finally` around the cleanup would keep the pool closing.
- ⚪ `apps/web/src/alerts/alerts.test.ts:119`, the "stays on when the re-post fails" test checks only the last shown state. It would be stronger to assert the full list `['on']`, so a brief flip to `off` and back is also caught.
- ⚪ `packages/shared/src/api/api.ts:138`, the old doc comment for `PushSubscribeBodySchema` now sits above the two new constants instead of above the schema (two stacked `/** */` blocks).
- ⚪ `packages/shared/src/api/api.ts:106`, the comment says "a 404, not a 500" but the route answers 422. Reword to match.

## Strengths
- Bookkeeping is now separated from the send outcome: a failed `markPushSent` is retried by the next accepted send, and a failed subscription delete never causes a second notification. Both have focused tests.
- `checkOnOpen` is a pure, generic function with injected `read`, `save`, `permission` and `show`, so the open logic is tested without a DOM.
- `notificationFor` guarantees a notification for every push, with tests for each bad input, which covers the iOS permission rule (AC-12).
- The body limit is a small, uniform guard with a typed error shape (`too_large`), and the tests check that nothing is stored.
- The DB suite now cleans up after itself more carefully, restoring faults it only cleared.

## Test coverage
Good. New logic in this diff is covered: `bootPush` (6 cases), the dispatcher bookkeeping failures, `checkOnOpen` (4 cases), `notificationFor` (7 cases), the 413 and 422 route cases and the id upper bound. Gaps: the `notificationclick` flow, the `use-alerts.ts` hook itself, and the Drizzle store, which runs only when someone sets `DATABASE_URL_DIRECT` locally (1 test file skipped in my run).
