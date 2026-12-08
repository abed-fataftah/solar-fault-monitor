# Review, feat/adjustable-limits (scoped to feature 6, spec 0005), 2026-12-06

**Reviewed by**: Sonnet 5.5 (author model not stated)
**Scope**: 59 files, branch vs main (narrowed to the overheat alert path)
**Verdict**: Changes requested

## Summary
The overheat thread is well built: a pure Uno step function with Unity tests, a pure `planTransitions`, one locked transaction per reading, a push dispatcher that runs after the commit and never throws, and a service worker that always shows something. I traced AC-1 to AC-16 and found no correctness blocker. The headline issue is test reliability: the only test of the real Drizzle transaction (row lock, `23505` retry, clear path) can pass while testing nothing, and never runs in CI. The rest are small resilience and coverage gaps.

## Major
### 🟠 The DB suite can pass while testing nothing, and never runs in CI, `apps/server/src/readings/store.db.test.ts:83`
**Problem**: The suite is `describe.skipIf(!url)`, and every case also starts with `if (state.anyOpen) return` (lines 83, 104, 121, 147). A returning test body is reported as passed, not skipped. Confirmed: any open fault on the shared dev branch turns the AC-6, AC-7, AC-8 and spec 0006 cases into silent no-ops. An `offline` fault opens by itself some seconds after any fake board run ends and stays open until the next reading, so the "dirty" state is the normal state after using the dev setup. Separately, CI sets no `DATABASE_URL_DIRECT`, so the whole suite is skipped there. Even when it runs, the AC-6 case cannot reach the `23505` retry (the row lock serializes the two posts), so that branch is never exercised.
**Why it matters**: Every route test uses `memory-store.ts` (343 lines), a second implementation of the store. The real Drizzle `ingestOnce` (lock, insert, board_state update, open/worse/clear writes, offline clear, duplicate path) is therefore verified only by this suite. The spec lists the concurrency case as a critical scenario, and a regression in the transaction would ship with a green run.
**Suggested fix**: Make the skip visible: use `ctx.skip()` (or `it.skipIf`) with a message, or fail loudly when the URL is set but the precondition is not met. Better, remove the precondition: have `beforeAll` close or ignore pre-existing open faults for the types under test, or point the suite at a dedicated Neon branch or schema. Add a CI job (or a scheduled one) with a Neon branch URL secret so the suite runs somewhere. Add a case that forces the `23505` path (for example a store wrapper that throws it once) so the retry is proven.

## Minor
### 🟡 A failed re-post on open flips a live subscription to "off", `apps/web/src/alerts/use-alerts.ts:69`
**Problem**: On open, the effect sets state from the real subscription, then awaits `saveSubscription`. If that POST fails (Render asleep, timeout, 5xx), the `catch` sets `'off'`, although the browser subscription and the server row still exist.
**Why it matters**: The switch shows off while pushes keep arriving, and the owner may think alerts are disabled. The server is often cold at app open on the free tier. A tap recovers it, but the UI is wrong in between.
**Suggested fix**: Keep the state from the browser read and treat the re-post failure separately (retry later or ignore). Only the browser read failing should fall back to `'off'`.

### 🟡 Service worker push and click handlers, the alerts hook and the alert page have no tests, `apps/web/src/sw.ts:42`
**Problem**: The branch that decides "payload or generic fallback" (`readPayload`, the options for each) and the `notificationclick` flow are inline in `sw.ts`. Only `isAppUrl` and the receipt helper are tested. `use-alerts.ts` (turn on, turn off, blocked, error paths) and `fault-page.tsx` have no tests either. The web Vitest runs in Node with no DOM.
**Why it matters**: AC-12 says every push must show a notification, because iOS revokes permission otherwise. That is the most important branching in the app, and it was proven only by the manual real push.
**Suggested fix**: Extract a pure `notificationFor(rawData)` returning `{ title, options }` and unit test valid, malformed, wrong-url and empty-data payloads. Test the `useAlerts` state machine with a small fake browser facts layer.

### 🟡 Public POST routes have no body size limit, `apps/server/src/push/routes.ts:20`
**Problem**: Only `/api/readings` has `bodyLimit`. `/api/push/subscribe`, `/unsubscribe` and `/receipts` call `c.req.text()` on an unauthenticated request with no cap, and `PushSubscribeBodySchema` (`packages/shared/src/api/api.ts:136`) has no max length on `endpoint`, `p256dh` or `auth`.
**Why it matters**: A large body is buffered in memory on a free instance with a small RAM limit, and long strings are stored in `push_subscriptions`. The spec accepts the missing per-IP rate limit, but not an unbounded body.
**Suggested fix**: Add a small `bodyLimit` (for example 4 KB) on the whole `/api/push` group, and `.max()` on the three strings.

### 🟡 An out-of-range fault id gives a 500, not a 404, `packages/shared/src/api/api.ts:106`
**Problem**: `FaultIdParamSchema` accepts any positive integer-valued number, including `1e30` or `99999999999999999999`. The `faults.id` column is `bigint`, so Postgres throws and the route answers 500 through `onError` (and logs an error).
**Why it matters**: AC-10 says an unknown id is 404. On the app, a 500 keeps the card on "connecting" and retries, instead of showing "not found".
**Suggested fix**: Add `.max(Number.MAX_SAFE_INTEGER)` (or the real bigint bound) to the schema so the route and the app both treat it as invalid.

### 🟡 Push bookkeeping failures cause duplicate sends and a lost `push_sent_at`, `apps/server/src/push/dispatch.ts:40`
**Problem**: In `sendRound`, `markSent()` and `deleteSubscription()` run inside the same promise as the send. If either throws after a 2xx, `allSettled` reports the subscriber as rejected and it is retried, so the phone gets a second notification. Also `markOnce` sets `done.marked = true` before the write (line 43), so a failed `markPushSent` is never retried and `push_sent_at` stays null for that fault.
**Why it matters**: `push_sent_at - detected_at` is the headline timing number for the defense (AC-14), and a null value also makes the boot push resend that fault for 5 minutes. A Neon wake-up error right after a send is plausible.
**Suggested fix**: Return the send outcome first, then do the bookkeeping in its own guarded step that logs and never changes the outcome. Set `done.marked` only after the write succeeds.

### 🟡 The boot push logic is untested, `apps/server/src/index.ts:72`
**Problem**: `bootPush` (window math, filter, dispatch, error log) lives inline in the entry file, which cannot be imported by a test. Only the SQL query is checked, by the skippable DB suite.
**Why it matters**: AC-8 is a spec acceptance criterion with "Boot" in the critical scenarios list. A wrong window or event kind would not be caught.
**Suggested fix**: Move it to a small function taking `{ store, push, now, log }` and cover it with the memory store (a 2 minute old open fault is pushed, a cleared or older one is not).

## Nits
- ⚪ `apps/server/src/readings/routes.ts:24`, `receivedAt` is taken before the transaction waits for the board lock, so a later-committing request can carry an earlier time than the fault it clears and trip `faults_cleared_after_opened`. Very unlikely with one board, and the ESP32 retry heals it; a one line comment would document it.
- ⚪ `apps/web/src/sw.ts:76`, `notificationclick` focuses `windows[0]` and does not catch a rejected `focus()`; with several windows it may focus a hidden one. Falling back to `openWindow(url)` on failure would be safer.
- ⚪ `apps/server/scripts/fake-board.ts:37`, the overheat constants are copied from `limits.h` and the comment still calls them placeholders; `ot` is final at 50.0. A drift test like the one for the limit ranges would keep them in step.
- ⚪ `apps/server/src/env.ts:20`, the `A mailto: or https: URL` doc comment sits above `EVAL_KEY`, not above `VAPID_SUBJECT` where it belongs.

## Strengths
- The Uno rule is one pure `stepFaults` with unsigned time arithmetic, a millis wrap test, and Unity cases for open, reset, hysteresis, early cooling and LCD clamping; the age counts from the first reading at or above the limit, as AC-1 says.
- `planTransitions` is pure with an exhaustive `never` switch, and the store applies it inside one board_state row lock with a single retry on `23505`; duplicates run no transitions.
- The device key check is constant time (SHA-256 then `timingSafeEqual`) and runs before the body is parsed; the push host allow list blocks internal addresses.
- The dispatcher never throws to the route, deletes 404/410 subscriptions, retries once for failed subscribers only, and skips a "started" retry for a fault that has cleared.
- The service worker always shows a notification and validates the click URL against `^/faults/\d+$`.

## Test coverage
Strong at the unit level: Unity tests for the Uno rule and LCD text, Vitest for `planTransitions` (every branch, mixed mask, null limit), `pushText` (both locales, isolates), the dispatcher (retry, 410, cleared-in-between, store failure), the device key, 413/422/401 routes and the fake board. Gaps: the real Drizzle store is covered only by the skippable DB suite (Major above), the `23505` retry branch is never forced, and the service worker handlers, `useAlerts`, `fault-page` and `bootPush` have no tests. Route tests run on `memory-store.ts`, so any drift from `store.ts` goes unnoticed.
