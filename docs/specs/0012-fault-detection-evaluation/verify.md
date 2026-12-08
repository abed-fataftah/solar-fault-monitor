# Verify: fault detection evaluation · spec 0012 · updated 2026-12-05

_Steps derived from spec 0012 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Setup for the local steps: `EVAL_KEY` and `EVAL_URL=http://localhost:8787` in `apps/server/.env`, `corepack pnpm dev` running, the migration applied (`corepack pnpm --filter @solar/server db:migrate`). End and exclude every check session with a reason like "verify check, not evaluation data", so it never enters the results.

## Commands

- [ ] `corepack pnpm test` → all suites pass, including `src/eval/score.test.ts`, `src/eval/routes.test.ts`, `src/eval/report.test.ts`, `scripts/eval*.test.ts`, `src/push/dispatch.test.ts` and the web `sw-receipt.test.ts` → AC-1 to AC-13
- [ ] `corepack pnpm check` and `corepack pnpm build` → clean → all
- [ ] Neon: `eval_sessions`, `eval_runs`, `push_sends`, `push_receipts` exist, `push_subscriptions.platform` exists, and both `*_one_open` partial unique indexes exist → AC-2, AC-3, AC-9, AC-10

## Keys and health

- [ ] With `EVAL_KEY` empty, restart the server: `GET /api/eval/state` → 404 `not_found` (also with a correct header) → AC-1
- [ ] With `EVAL_KEY` set: no `X-Eval-Key` → 401; a wrong key → 401; the right key → 200 → AC-1
- [ ] `POST /api/push/receipts` with no key and a valid body → 204 → AC-1, AC-10
- [ ] `GET /api/health` → has `bootedAt`; it changes after a server restart and not between two calls → AC-12 (Value sourcing: boot change)

## Sessions and runs (local, fake board)

- [ ] `corepack pnpm eval` → asks a label, opens a session; `GET /api/eval/state` shows its `limits` equal to `board_state.limits` and `offlineAfterS` equal to `settings.offline_after_s` → AC-2 (Value sourcing: start session)
- [ ] Open a second session with a direct `POST /api/eval/sessions` → 409 `session_open` → AC-2
- [ ] Runner, real trial, shading, while `corepack pnpm fake-board --scenario shading` plays: press Enter before the sheet frames → the run starts, "fault #N shading opened" prints, then "detected"; press Enter to restore; "cleared" prints; the outcome line reads `detected · cleared in …` → AC-3, AC-6, AC-7, AC-12
- [ ] The run's `startedAt` is the server time of your Enter (compare with the server log), not the laptop time → Value sourcing: start run
- [ ] Shading and overheat runs get `windowS`/`clearWindowS` 60/60 and 180/180; an offline run gets `offlineAfterS + 60` / 120 (change `settings.offline_after_s` on the dev branch, open a new session, and check it follows) → AC-3 (Value sourcing: windows)
- [ ] Method prompt pre fills the per type default ("sheet over the panel" for shading); typing another method stores it → Value sourcing: method default
- [ ] Start a trial while a fault is open → the runner prints the plain word reason and waits until it clears; a direct `POST /api/eval/runs` answers 409 `fault_open` with the open `faultIds` → AC-4
- [ ] Post a reading with a different `limits` object (fake board edit or curl) → the next start answers 409 `limits_changed` → AC-3
- [ ] A dark reading (`--scenario night` during the cup frames) → a demo start answers 409 `dark`; a real trial still starts → AC-4
- [ ] Demo mode on (`flags = 2` reading) → a non chained start answers 409 `demo_on` → AC-4
- [ ] `POST /api/eval/runs` with `{ kind: 'trial', expectedType: 'offline', demo: true, … }` → 422; a demo trial expecting `shading` without `chainFrom` → 422 → AC-3, AC-4
- [ ] Runner, demo cycle, while `--scenario demo` plays: four chained steps, the runner refuses an Enter before 12 s, each step scores `detected`, the summary shows a handover time on every step and no extra faults → AC-5, AC-7, AC-8, AC-12
- [ ] Chain from a step that was not detected → 409 `chain_broken`, and the runner says to long press, wait for the clear, and start fresh → AC-5
- [ ] Runner, quiet run `hand_wave` (5 min) or end it early with Enter → outcome `quiet`; with a fault caused during it, it is listed as a false alarm → AC-8, AC-12
- [ ] Ctrl+C during an open trial → the run ends with `aborted: true` → AC-12
- [ ] Kill the runner mid trial (close the terminal), start it again → it resumes the session and offers to abort the open run → AC-12
- [ ] Restart the server during a run → the runner warns "the server restarted" and offers to invalidate the run → AC-12
- [ ] Invalidate a run from the menu with a reason, then make it valid again → `invalid`/`invalidReason` follow; invalidating an open run → 409 `run_open` → AC-3
- [ ] End session with a run open → 409 `run_open`; end it, then exclude with an empty reason → 422; with a reason → excluded → AC-2

## Push sends and receipts (phones)

- [ ] Subscribe from an iPhone, an Android phone and a desktop browser → `push_subscriptions.platform` is `ios`, `android`, `other`; resubscribing updates it → AC-9 (Value sourcing: subscribe)
- [ ] Cause a fault → one `push_sends` row per subscription with `attempt = 1`, `status_code`, `accepted`, `platform` copied from the subscription; force a failure (bad endpoint) → a second row with `attempt = 2` → AC-9 (Value sourcing: send push)
- [ ] During an open session, the phone shows the push → one `push_receipts` row with that subscription's `platform`; a repeat of the same receipt writes nothing → AC-10 (Value sourcing: record receipt)
- [ ] With no open session, a receipt answers 204 and writes nothing; an unknown `faultId` or endpoint → 204, nothing written; a bad body → 422 → AC-10
- [ ] The push payload carries `faultId` and `event`; a fallback push (unreadable payload) sends no receipt → AC-10 (Value sourcing: service worker)
- [ ] The receipt goes to `VITE_API_URL` in production (check the network tab of the deployed site's worker) → AC-10 (Value sourcing: API base)
- [ ] The scored run shows per phone `serverToPushMs`, `deliveryMs`, `alertMs` and `backToNormalMs`; a retried send is flagged `retried` → AC-11

## Report

- [ ] `corepack pnpm eval:report` → writes `docs/evaluation/results.md`, `runs.csv`, `receipts.csv`; only closed, non excluded sessions and their ended runs are in → AC-13
- [ ] Run it twice → the files differ only in the "Generated at" line → AC-13
- [ ] `--session <id>` picks sessions, including an excluded one → AC-13
- [ ] `results.md` has every section of AC-13 (sessions with a limits warning when they differ, detection with Wilson intervals, confusion, extras and reopened, false alarms with the 3 ÷ hours bound at zero, timing, clearing, delivery and coverage, lists), seconds to 1 decimal → AC-13 (Value sourcing: report)
- [ ] The runner's trial menu shows done/target per type that matches `progress` in the report over the non excluded sessions → AC-12 (Value sourcing: runner menu)

## Deployed (build plan task 13 and the real evaluation)

- [ ] `EVAL_KEY` set on Render, deploy, a short dry run session against the deployed server with one real iPhone and one Android receipt each, then excluded → AC-1, AC-10
- [ ] AC-14: the included sessions reach 10 scored real trials per type, 5 demo trials for each of the four demo types and one of each quiet scenario; `results.md` and the CSVs are committed and a rerun reproduces them → AC-14

## Acceptance criteria coverage

- AC-1: keys and health steps, the deployed dry run
- AC-2: sessions steps, end and exclude
- AC-3: run starts, windows, restore, end, invalidate, limits changed
- AC-4: fault open, demo on, dark, the 422 demo rules
- AC-5: demo cycle and chain broken
- AC-6: shading trial detection; misclassification, late and wrong mode are covered by `score.test.ts`
- AC-7: restore and clear in the shading trial, demo handover
- AC-8: quiet run false alarms, no extras in the demo cycle
- AC-9: platform on subscribe, send rows per attempt
- AC-10: receipt gate, payload fields, service worker target
- AC-11: per phone stages in the scored run
- AC-12: every runner step
- AC-13: report steps
- AC-14: the real evaluation
