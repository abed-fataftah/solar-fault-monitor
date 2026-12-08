# 0012. Fault detection evaluation

**Date**: 2026-12-05
**Status**: In Progress

## Summary

This spec adds a way to measure how well the system catches faults, so your results chapter has real numbers. A laptop script (the runner) walks you through each trial: you pick the expected fault, press Enter, then apply the hair dryer, sheet or unplug, and the server stamps that moment on the same clock it uses for faults. The server now records every push it sends to each phone, and each phone sends a tiny receipt when it shows one, so delivery is timed per phone. A report script works out the detection rate (with a confidence range), the wrong guesses (like shading read as broken), the false alarms per hour and the alert time, all from the saved history, so you can rerun it at any time. The plan is 50 real trials, 20 demo trials and about 1.5 hours of quiet runs, against the deployed system.

## Requirements

**User stories**:
- As the author of the results chapter, I want a detection rate per fault type, real and demo, so that I can show the fault logic is correct.
- As the author, I want to see exactly which faults were mistaken for which (shading read as panel cut, for example), so that I can answer the committee's hardest question with a table.
- As the author, I want false alarms counted while nothing is wrong, so that I can claim the system stays quiet in normal use.
- As the author, I want the time from the board's decision to the push on each phone, split into stages, so that I can explain where the time goes.
- As the person running the evaluation alone, I want a guided script that marks each moment with one Enter press and keeps count, so that I can run about 70 trials without a notebook.

**Acceptance criteria** (terms: a **session** is one sitting; a **run** is a **trial** (you cause an expected fault) or a **quiet run** (you cause nothing); **mark** means the server stamps its own Node clock when the request arrives; **type order** is the order of `FAULT_TYPES` in `packages/shared`; all scoring is computed on read, never saved):

- **AC-1**: Off by default and keyed. `EVAL_KEY` is optional in the server env schema (min 32 characters when set). When it is unset, every `/api/eval/*` route answers 404 `not_found`. When it is set, a missing or wrong `X-Eval-Key` header answers 401 `unauthorized`. `POST /api/push/receipts` is public and needs no key.
- **AC-2**: Sessions. `POST /api/eval/sessions { label, note? }` opens a session, marks `started_at`, and copies `board_state.limits` (may be null) and `settings.offline_after_s` onto it. A second open session answers 409 `conflict` with `reason: 'session_open'`. `POST /api/eval/sessions/:id/end` marks `ended_at`, and answers 409 `run_open` while a run in it is open. `POST /api/eval/sessions/:id/exclude { excluded, reason? }` sets or clears the exclusion on a closed session; `excluded: true` without a non empty `reason` answers 422, and an open session answers 409 `session_open`. `GET /api/eval/sessions` lists every session, newest first. `GET /api/eval/state` returns the open session (or null), its open run (or null) and its last run (or null), each run scored.
- **AC-3**: Runs. `POST /api/eval/runs` opens a run in the open session (409 `no_session` if none, 409 `run_open` if a run is open) and marks `started_at`. A trial body is `{ kind: 'trial', expectedType, demo, method, note?, chainFrom? }`; a demo trial with `expectedType: 'offline'` answers 422. The server sets `window_s` (overheat 180; offline the session's `offline_after_s + 60`; everything else 60) and `clear_window_s` (overheat 180, offline 120, everything else 60). A quiet body is `{ kind: 'quiet', quietScenario, note? }`. Every start answers 409 `limits_changed` when `board_state.limits` differs from the session's snapshot. `POST /api/eval/runs/:id/restore` marks `restored_at` on an open trial (409 `run_not_open` otherwise, 422 for a quiet run or if already restored). `POST /api/eval/runs/:id/end { aborted? }` marks `ended_at` (409 `run_not_open` if already ended). `POST /api/eval/runs/:id/invalidate { reason }` marks an ended run invalid with a required reason (409 `run_open` while open); `{ valid: true }` undoes it.
- **AC-4**: Clean start and board mode. A run start answers 409 `fault_open` (with the open fault ids) while any fault is open, and 409 `demo_on` while `board_state.last_demo` is true, except for a chained demo start (AC-5). A demo trial without `chainFrom` must expect `overheat` (demo mode always starts there), else 422. A demo trial start answers 409 `dark` when the latest reading has `dark` set (the Uno skips demo shading at night). Night is not a fault and never blocks a real trial or a quiet run.
- **AC-5**: Demo cycle chain. A demo trial with `chainFrom: <id>` needs that run to be the session's open demo trial, scored `detected`, with `expectedType` the next step in the order overheat, shading, low output, panel cut (else 409 `chain_broken` or 422). In one transaction, the server sets the previous run's `restored_at` and `ended_at` and the new run's `started_at` to one mark. The clean start rule passes only when every open fault is the previous run's match; `demo_on` does not block a chained start. The long press ends the cycle with `restore` then `end` on the last trial. After a `chain_broken` answer, the runner tells you to long press, wait for the clear, and start a fresh cycle.
- **AC-6**: Detection scoring. The detection window is `[started_at − 3 s, started_at + window_s]`. The **match** is the first fault (by `opened_at`, ties by type order, then `id`) in the window with `type = expected_type` and `demo = run.demo`. Outcomes: `detected` (a match; flagged `early` when it opened before `started_at`); `late` (no match in the window, but one opens before `ended_at`); `wrong_mode` (no match, but the expected type opened in the window with the other `demo` flag); `misclassified` as the first other fault opened in the window, ignoring the previous demo step's fault; `missed` (nothing). Runs that are aborted, invalid or still open are `aborted`, `invalid` or `pending`, and count in no rate.
- **AC-7**: Clearing scoring. For a detected or late real trial with `restored_at`: `cleared` if the match's `cleared_at` is in `[restored_at, restored_at + clear_window_s]`, with clear time `cleared_at − restored_at`; `cleared_before_restore` if `cleared_at < restored_at`; `not_cleared` otherwise; `not_restored` when there is no restore. For demo trials the same check is reported as **handover time** (the match's `cleared_at − restored_at`), never pooled with real clearing.
- **AC-8**: Extra faults and false alarms. In a trial, a fault that opens in `[started_at − 3 s, ended_at]` is an **extra fault** unless it is one of these: the match, the misclassification fault, the previous demo step's fault, or the same type as the match opening again after the match cleared (counted as **reopened**). Extra faults are reported per type and are not false alarms. In a quiet run, every fault opened in `[started_at, ended_at]` is a **false alarm**. False alarms per hour = quiet false alarms ÷ total quiet hours, overall and per scenario, with offline false alarms reported apart (a WiFi drop is not fault logic). Faults opened inside a session but outside every run are listed as **between runs** and counted nowhere.
- **AC-9**: Push sends. `push_subscriptions` gains `platform` (`ios`, `android`, `other`), set from the subscribe request's `User-Agent` (`iPhone|iPad|iPod` → `ios`, `Android` → `android`, else `other`) and updated on every resubscribe. The push dispatcher writes one `push_sends` row for every send attempt to every subscription, started and cleared, first try and retry: fault, subscription, platform, event, attempt (1 or 2), `sent_at` (the moment the push service answered), status code (null on a network error) and accepted (2xx). `push_sent_at` keeps its current meaning.
- **AC-10**: Push receipts. `PushPayloadSchema` gains optional `faultId` and `event` (`started` or `cleared`), which `pushPayload` always sets. The service worker, after `showNotification` resolves and inside the same `waitUntil`, posts `{ faultId, event, endpoint }` (its own `pushManager` subscription endpoint) to `${API_URL}/api/push/receipts` (the same base URL the app uses, allowed by the existing CORS for `APP_ORIGIN`), once, with `AbortSignal.timeout(5000)`, no retry, and any failure swallowed. A payload without `faultId` or `event`, or a fallback payload, sends no receipt. The route answers 204 for every valid body and records a row only when a session is open, the fault exists, and the endpoint matches a saved subscription; the receipt copies that subscription's `platform`; a repeat for the same (fault, subscription, event) records nothing. An invalid body answers 422.
- **AC-11**: Timing. Per phone (subscription), per detected or late trial, in milliseconds: **stimulus to detection** `detected_at − started_at` (real board faults only; demo is left out; for offline it is reported as **offline timeout**); **upload** `opened_at − detected_at` (for offline: **timer delay**); **server to push** accepted send `sent_at − opened_at`; **delivery** `receipt.received_at − accepted send sent_at` (flagged `retried` when the accepted send was attempt 2); and the headline **alert time** `receipt.received_at − detected_at`. **Back to normal time** = cleared receipt − the accepted cleared send, its own metric, never pooled with alert time. A stage with a missing end is left out, never zero; negative values are kept as they are and counted. Statistics per group: n, median (mean of the two middle values when n is even), min, max, mean. **Receipt coverage** = receipts ÷ accepted sends, per platform, for faults opened inside included sessions. Platform `other` is listed apart and left out of headline tables.
- **AC-12**: The runner. `corepack pnpm eval` (`apps/server/scripts/eval.ts`, `node:readline/promises`, reads `EVAL_URL` and `EVAL_KEY` from `apps/server/.env`) calls `GET /api/eval/state` first: it resumes the open session, and offers to abort an open run left by a crash. Then it shows a menu: trial (real), demo cycle, quiet run, invalidate a run, end session. The trial menu lists each type with its count done across included sessions out of the plan (10 real each; 5 demo each for overheat, shading, low output and panel cut), suggests the type furthest from its target, and pre-fills `method` from a per type default you can edit. Before a start it shows any 409 reason in plain words and waits (open fault until it clears, demo on, dark, limits changed). The prompt reads "Press Enter, then apply the stimulus". While a run is open it polls `GET /api/eval/runs/:id` every 1 s and prints state changes (fault opened, send and receipt per phone, cleared). After detection or the window, it asks you to remove the stimulus and press Enter (restore), waits for the clear window, ends the run, and prints one outcome line. Quiet runs count down (room_light and sun 30 min, full_cover and hand_wave 5 min, dusk until you press Enter) and can end early with Enter. Demo cycle mode asks for Enter before each button press, chains each press with `chainFrom`, shows a 12 s countdown and refuses Enter before it ends (so a press is never only remembered or ignored by the board), and ends with the long press. Ctrl+C ends the open run with `aborted: true`. It polls `GET /api/health` (which gains `bootedAt`) and, when the server boot time changes during a run, prints a warning and offers to invalidate the run.
- **AC-13**: The report. `corepack pnpm eval:report` calls `GET /api/eval/report` and writes `docs/evaluation/results.md`, `docs/evaluation/runs.csv` (one row per run, every scored field, times in ms) and `docs/evaluation/receipts.csv` (one row per receipt with its send and stages). By default it includes closed, non excluded sessions and their ended runs only. `results.md` holds:
  - **sessions**: label, date, length, limits, `offline_after_s`, and a warning when the included sessions used different limits;
  - **detection per type**, real and demo apart: trials, detected (early flagged), late, wrong mode, misclassified, missed, and the rate with its Wilson 95% interval;
  - **confusion tables**, one for real and one for demo: expected type by detected type plus "none";
  - **extra faults and reopened** per type;
  - **false alarms**: quiet runs per scenario with hours, count and per hour rate; when the count is zero, the upper bound 3 ÷ hours; offline apart; and each quiet false alarm listed with its type, trigger and worst value against its limit;
  - **timing**: headline alert time per type and platform; the stage breakdown per type (median and max); stimulus to detection per real type; the count of negative values;
  - **clearing**: real clearing, demo handover, back to normal time; **delivery**: retries and receipt coverage per platform;
  - **lists**: excluded sessions, invalid runs (with reasons), aborted runs and between run faults.
  
  Markdown shows seconds to 1 decimal. The same data always gives byte identical files, apart from the "generated at" line (fixed ordering by id).
- **AC-14** (real board, the evaluation itself): against the deployed server, with the board calibrated (spec 0008) and both phones installed, the included sessions hold at least 10 scored real trials per fault type, 5 scored demo trials for each of the four demo types, and one of each quiet scenario. `results.md` and the CSVs are committed, and running the report again reproduces them.

## Decision

**Chosen option**: Option 2: a server scored evaluation log with a guided laptop runner, per phone send records and phone receipts.

Record only raw facts (server stamped session and run marks, the existing fault rows, every push send attempt, per phone receipts), score them with one pure function on the server, and drive it all from a readline runner and a report script that talk to keyed `/api/eval` routes.

**Implementation skills**: `hono` (`honojs/skills`, `.claude/skills/hono/`) · `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `neon-postgres` (`neondatabase/agent-skills`, `.claude/skills/neon-postgres/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

Code lives by feature: `packages/shared/src/eval/` (Zod schemas and DTOs), `apps/server/src/eval/` (`score.ts` pure, `store.ts` Drizzle plus a memory store for route tests, `routes.ts`, `receipts.ts`), `apps/server/src/push/` (`push_sends` writes, subscribe platform), `apps/server/scripts/eval.ts` and `eval-report.ts`, `apps/web/src/sw.ts` (the receipt).

**Data model sketch** (one migration; every time column is set from the server's Node clock, like `faults`):

`eval_sessions`
| Column | Type | Rule |
|---|---|---|
| `id` | bigint identity PK | |
| `label` | text not null | 1 to 80 characters |
| `note` | text null | |
| `started_at` | timestamptz not null | |
| `ended_at` | timestamptz null | `>= started_at`; partial unique index: one row with `ended_at is null` |
| `limits` | jsonb null (`Limits`) | copied from `board_state.limits` at start |
| `offline_after_s` | integer not null | copied from `settings` at start |
| `excluded` | boolean not null default false | |
| `exclude_reason` | text null | check: `excluded = (exclude_reason is not null)` |

`eval_runs`
| Column | Type | Rule |
|---|---|---|
| `id` | bigint identity PK | |
| `session_id` | bigint not null FK `eval_sessions` restrict | index |
| `kind` | enum `eval_run_kind` (`trial`, `quiet`) not null | |
| `expected_type` | `fault_type` null | trial only |
| `demo` | boolean null | trial only; `false` when `expected_type = 'offline'` |
| `method` | text null | trial only, 1 to 80 characters |
| `chain_from` | bigint null FK `eval_runs` restrict | demo trial only, the previous step |
| `quiet_scenario` | enum `eval_quiet_scenario` (`room_light`, `sun`, `dusk`, `full_cover`, `hand_wave`) null | quiet only |
| `window_s` | integer null | trial only, > 0 |
| `clear_window_s` | integer null | trial only, > 0 |
| `started_at` | timestamptz not null | trial: the stimulus mark; quiet: the start |
| `restored_at` | timestamptz null | trial only, `>= started_at` |
| `ended_at` | timestamptz null | `>= started_at`; partial unique index: one row with `ended_at is null` |
| `aborted` | boolean not null default false | |
| `invalid` | boolean not null default false | only on an ended run |
| `invalid_reason` | text null | check: `invalid = (invalid_reason is not null)` |
| `note` | text null | |

Check `eval_runs_kind_fields`: a trial has `expected_type`, `demo`, `method`, `window_s`, `clear_window_s` not null and `quiet_scenario` null; a quiet run has `quiet_scenario` not null and `expected_type`, `demo`, `method`, `chain_from`, `window_s`, `clear_window_s`, `restored_at` null; `chain_from` is null unless `demo`.

`push_subscriptions` (existing) gains `platform` enum `push_platform` (`ios`, `android`, `other`) not null default `other`.

`push_sends`
| Column | Type | Rule |
|---|---|---|
| `id` | bigint identity PK | |
| `fault_id` | bigint not null FK `faults` restrict | index |
| `subscription_id` | bigint null FK `push_subscriptions` on delete set null | |
| `platform` | `push_platform` not null | copied from the subscription at send |
| `event` | enum `push_event` (`started`, `cleared`) not null | |
| `attempt` | smallint not null | 1 or 2 |
| `sent_at` | timestamptz not null | when the push service answered (or failed) |
| `status_code` | smallint null | null on a network error |
| `accepted` | boolean not null | 2xx |

`push_receipts`
| Column | Type | Rule |
|---|---|---|
| `id` | bigint identity PK | |
| `fault_id` | bigint not null FK `faults` restrict | |
| `subscription_id` | bigint null FK `push_subscriptions` on delete set null | |
| `event` | `push_event` not null | |
| `platform` | `push_platform` not null | copied from the subscription |
| `received_at` | timestamptz not null | index |

Unique `push_receipts_once` on (`fault_id`, `subscription_id`, `event`).

Relationships: session 1:N runs; run 0..1:1 chained next run; fault 1:N sends and 1:N receipts; subscription 0..1:N sends and receipts. A receipt pairs with the accepted send of the same (fault, subscription, event). Runs and faults have no foreign key: they are matched by time in `score.ts`. No outcome is stored. Nothing here is pruned (the prune job only touches `readings`); `push_sends` grows by a few rows per fault.

**State transitions**:
- Session: `open` (`ended_at` null) → `closed`; a closed session toggles `excluded`.
- Trial: `open` → `restored` → `ended`, or → `ended` with `aborted`; a chained start ends the previous trial in the same transaction. An ended run toggles `invalid`. Quiet run: `open` → `ended` (or aborted).
- Scored trial outcome (computed): `pending` · `detected` (± `early`) · `late` · `wrong_mode` · `misclassified` · `missed` · `aborted` · `invalid`; clearing: `cleared` · `cleared_before_restore` · `not_cleared` · `not_restored` (demo: handover time).

**API surface** (every `/api/eval` route: `X-Eval-Key`, 404 when `EVAL_KEY` is unset, 401 on a bad key; 409 bodies are `{ ok: false, error: 'conflict', reason, faultIds? }`):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/eval/state` | GET | none | `{ session, openRun, lastRun }` | eval key | |
| `/api/eval/sessions` | POST | `label`: string (req), `note`: string (opt) | `EvalSessionDto` (201) | eval key | 409 `session_open`, 422 |
| `/api/eval/sessions` | GET | none | `EvalSessionDto[]` newest first | eval key | |
| `/api/eval/sessions/:id/end` | POST | none | `EvalSessionDto` | eval key | 404, 409 `run_open` |
| `/api/eval/sessions/:id/exclude` | POST | `excluded`: boolean (req), `reason`: string (req when true) | `EvalSessionDto` | eval key | 404, 409 `session_open`, 422 |
| `/api/eval/runs` | POST | `kind` (req) + trial fields (`chainFrom` opt) or quiet fields | `ScoredRunDto` (201) | eval key | 409 `no_session` · `run_open` · `fault_open` · `demo_on` · `dark` · `limits_changed` · `chain_broken`, 422 |
| `/api/eval/runs/:id` | GET | none | `ScoredRunDto` (run, outcome, match, candidates, extra faults, sends, receipts, stages, clearing) | eval key | 404 |
| `/api/eval/runs/:id/restore` | POST | none | `ScoredRunDto` | eval key | 404, 409 `run_not_open`, 422 |
| `/api/eval/runs/:id/end` | POST | `aborted`: boolean (opt) | `ScoredRunDto` | eval key | 404, 409 `run_not_open` |
| `/api/eval/runs/:id/invalidate` | POST | `reason`: string (req) or `valid: true` | `ScoredRunDto` | eval key | 404, 409 `run_open`, 422 |
| `/api/eval/report` | GET | `session`: id (opt, repeatable; default every closed non excluded session) | `EvalReportDto` (sessions, scored runs, sends, receipts, aggregates, plan progress, between run faults) | eval key | 422 |
| `/api/push/receipts` | POST | `faultId`: id (req), `event` (req), `endpoint`: url (req) | 204, always for a valid body | public | 422 |
| `/api/health` (existing) | GET | none | gains `bootedAt` | public | |

`ApiError` gains `'conflict'` with an optional `reason` and `faultIds`. The report returns everything in one response (under 200 runs and a few hundred sends and receipts; no paging needed at this size).

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Start session | `started_at`, `limits`, `offline_after_s` | server clock; `board_state.limits`; `settings.offline_after_s` |
| Start run | `started_at` (stimulus moment) | server clock when the runner's POST arrives (your Enter plus one laptop to Render hop, about 0.1 to 0.3 s; the 3 s early grace absorbs a stimulus applied slightly before Enter) |
| Start run | `window_s`, `clear_window_s` | AC-3 constants and the session's `offline_after_s` |
| Start run | `method` default | runner table: overheat "hair dryer on the LM35", shading "sheet over the panel", panel_cut "panel lead unplugged", low_output "cells partly covered" (updated after the spec 0008 desk calibration), offline "ESP32 unplugged", demo "demo button" |
| Start run | open faults, demo mode, dark, limits now | `faults` where `cleared_at is null`; `board_state.last_demo`; latest `readings.dark`; `board_state.limits` |
| Chained start | next step, previous match | demo order constant (spec 0009); `score.ts` on the `chain_from` run |
| Score trial | match, candidates, extra faults, reopened | `faults` (`type`, `demo`, `opened_at`, `cleared_at`, `id`) against the run's marks and windows; ties by type order |
| Score trial | detection moment | `faults.detected_at` (board decision backdated by its age; for offline, `last_seen + window`, spec 0006) |
| Score trial | push handed off, per phone | `push_sends` accepted row for (fault, subscription, event); `attempt` for the retry flag |
| Score trial | phone shown | `push_receipts.received_at` for (fault, subscription, event) |
| Subscribe | `platform` | subscribe request `User-Agent` (AC-9 rule) |
| Send push | `push_sends` row | dispatcher: subscription, `event.kind`, attempt, push service response |
| Record receipt | `subscription_id`, `platform` | `push_subscriptions` row whose `endpoint` equals the body's `endpoint` |
| Record receipt | is a session open | `eval_sessions` with `ended_at is null` |
| Service worker | `faultId`, `event` | new `PushPayload` fields set in `push/text.ts` `pushPayload` from `event.fault.id` and `event.kind` |
| Service worker | `endpoint`, API base | `self.registration.pushManager.getSubscription()`; `API_URL` (`VITE_API_URL`, `apps/web/src/api.ts`) |
| Runner | boot change | `GET /api/health` `bootedAt` (the server's boot time, set once in `index.ts`) |
| Runner menu | counts and targets | `EvalReportDto.progress` (scored, non aborted, valid trials in included sessions per type and `demo`); runner constants 10 real per type, 5 demo for the four demo types, 0 demo for offline |
| Runner | quiet durations, press spacing | runner constants (AC-12); 12 s = the 10 s demo minimum plus one reading and margin |
| Report | rate interval | Wilson score interval, z = 1.96, from detected and scored trial counts |
| Report | false alarms per hour, zero bound | quiet false alarm count ÷ sum of quiet `ended_at − started_at`; 3 ÷ hours when zero |
| Report | quiet false alarm detail | `faults.trigger_value`, `worst_value`, `limit_value` |

**Key invariants**:
- At most one open session and one open run (partial unique indexes back the 409s).
- Trial and quiet fields are consistent with `kind` (check constraint); an offline trial is never demo; a demo cycle starts at overheat and follows the step order.
- A session's limits snapshot never changes, and no run starts under different limits.
- Outcomes are never stored; `score.ts` is pure (`(run, sessionRuns, faults, sends, receipts, now) → ScoredRun`) and the runner, the run routes and the report all use it.
- A receipt is recorded at most once per (fault, subscription, event), and only inside an open session.
- Excluded sessions and aborted, invalid or open runs never enter a rate, a plan count or a statistic; they are only listed. Extra faults in trials are never counted as false alarms.

**Security model**:
- `/api/eval/*` is owner only: the `EVAL_KEY` header, compared in constant time like `DEVICE_KEY`; unset means the routes do not exist (404).
- `POST /api/push/receipts` is public because a service worker cannot hold a secret. Its harm is capped: it writes only during an open session, only for a real fault and a saved subscription endpoint, once per (fault, subscription, event), and it always answers 204. Rate limiting stays with the existing deferred item.
- No personal data: subscriptions and receipts keep a platform word, not the User-Agent.

**Configuration required**:
- `EVAL_KEY`: optional server secret (min 32 characters) that enables and guards `/api/eval`. Set it on the Render web service (`sync: false` in `render.yaml`), in `apps/server/.env` for the scripts, and documented in `apps/server/.env.example`.
- `EVAL_URL`: scripts only (`apps/server/.env`), the server base URL the runner and report call (the deployed Render URL for the real evaluation, `http://localhost:8787` with the fake board).

**Critical test scenarios**:
- Happy path: fake board `overheat` against the local server: session, trial, the fault opens, a send and a receipt per phone, restore, it clears; the run scores `detected` and `cleared` with every stage filled, verifies **AC-3**, **AC-6**, **AC-7**, **AC-11**.
- Misclassification and extras: a shading trial with only `panel_cut` scores `misclassified` as `panel_cut`; with both, `detected` plus one extra fault (no false alarm); a match after the window scores `late`, verifies **AC-6**, **AC-8**.
- Demo chain: four chained demo trials then the long press; each previous demo fault passes the clean start, each handover is timed, no handover fault is extra; chaining after a missed step answers `chain_broken`, verifies **AC-4**, **AC-5**, **AC-7**.
- Clean start refused: a real fault open gives 409 `fault_open`; demo on gives `demo_on`; a demo start in the dark gives `dark`, verifies **AC-4**.
- Sends: a failed first send and an accepted retry write two `push_sends` rows and the delivery is flagged `retried`, verifies **AC-9**, **AC-11**.
- Receipt gate: no open session, an unknown fault, an unknown endpoint and a repeat all answer 204 and write nothing, verifies **AC-10**.
- Auth: `EVAL_KEY` unset gives 404 on every eval route; a wrong key gives 401, verifies **AC-1**.
- Report: two runs over the same data give identical files apart from the generated at line; a session with an open run is left out by default, verifies **AC-13**.

## Build plan

Tracer Bullet: one overheat trial scored end to end on the fake board first, then the phone leg, then the rest of the run kinds, then the report, then the real evaluation.

**Milestone 1. Thin thread: one trial scored** (fake board, local server)
1. [x] Migration for `eval_sessions`, `eval_runs`, `push_sends`, `push_receipts`, `push_subscriptions.platform` and their enums, checks and indexes (the whole target model in one migration, since every slice needs it), applied to the Neon dev branch, satisfies **AC-2**, **AC-3**, **AC-9**, **AC-10**
2. [x] `packages/shared/src/eval/`: request schemas, `EvalSessionDto`, `ScoredRunDto`, `EvalReportDto`, the `conflict` error shape; `EVAL_KEY` in the env schema and `.env.example`, satisfies **AC-1**, **AC-2**, **AC-3**
3. [x] `apps/server/src/eval/`: key middleware, store (DB and memory), state, session and run routes with the server marks and window constants, satisfies **AC-1**, **AC-2**, **AC-3**
4. [x] `score.ts`: detection outcomes, clearing and the board side stages, with Vitest over hand built fault timelines, satisfies **AC-6**, **AC-7**, **AC-11**
5. [x] Bare runner: resume through `state`, one overheat trial with Enter, poll, restore, end, outcome line, checked with `corepack pnpm fake-board`, satisfies **AC-12**

**Milestone 2. Per phone sends and receipts**
6. [x] Subscribe sets `platform`; the dispatcher writes `push_sends` for every attempt; tests updated, satisfies **AC-9**
7. [x] `PushPayload` gains optional `faultId` and `event`; `POST /api/push/receipts` with the gate and the once rule, plus route tests, satisfies **AC-10**
8. [x] Service worker posts the receipt after `showNotification` with the 5 s timeout; the runner prints sends and receipts; the scorer adds per phone stages, back to normal time, retries and coverage, satisfies **AC-10**, **AC-11**, **AC-12**

**Milestone 3. Every run kind**
9. [x] Start guards (`fault_open`, `demo_on`, `dark`, `limits_changed`), the chained demo start in one transaction, and invalidate, with route tests, satisfies **AC-3**, **AC-4**, **AC-5**
10. [x] Extra faults, reopened, quiet false alarms, late, wrong mode and misclassification, with Vitest cases from the scenarios above, satisfies **AC-6**, **AC-8**
11. [x] Runner: plan progress and suggestion, method defaults, plain word 409 reasons, quiet runs with countdown, demo cycle mode with the 12 s countdown, Ctrl+C abort, `bootedAt` watch, invalidate, end and exclude session, checked with the fake board `demo`, `shading`, `cut` and `offline` scenarios, satisfies **AC-4**, **AC-5**, **AC-12**

**Milestone 4. Report**
12. [x] `GET /api/eval/report` with the aggregates (Wilson interval, zero bound, limits warning), and `eval-report.ts` writing `results.md`, `runs.csv` and `receipts.csv`, with a determinism test, satisfies **AC-11**, **AC-13**
13. [ ] `EVAL_KEY` on Render, deploy, and a short dry run session against the deployed server with a real iPhone and Android receipt each, then exclude it, satisfies **AC-1**, **AC-10**

**Milestone 5. Run the evaluation** (needs features 5, 6 and 9 proven on the real board)
14. [ ] Sessions over several days and light conditions until the plan is met, excluding a broken session or invalidating a botched run with a reason, satisfies **AC-14**
15. [ ] Generate and commit the report; write the methods paragraph (stimulus methods, windows, limits, the Enter mark bias, the early grace) beside it in `docs/evaluation/README.md`, satisfies **AC-13**, **AC-14**

## Consequences

**Positive**:
- Every number in the results chapter traces to saved rows and one tested function; fixing a scoring rule updates all results with one report rerun.
- Per phone send records make delivery honest: each phone is timed from its own send, and retries are visible instead of hidden in the average.
- The stage breakdown shows where time goes (board confirm, upload, server, Apple or Google delivery), and the receipts prove pushes reach a real phone.

**Negative / tradeoffs**:
- Four new tables, a new column, twelve routes, two scripts, a dispatcher change and a service worker change for a feature used for a few days; it is the biggest non product piece in the repo.
- The stimulus mark is your Enter press plus one network hop, so "stimulus to detection" carries human reaction time; the headline alert time avoids it by starting at `detected_at`.
- A receipt is sent after the notification shows, so delivery and headline times are slightly overstated (the honest direction).
- Receipts depend on the service worker being allowed a `fetch` during a push event; if a platform drops it, coverage shows the gap.
- The dispatcher now writes a row per send in normal use too (a few rows per fault, never pruned).
- Evaluation faults are real fault rows, so History will hold many of them; the demo switch hides only the demo ones.
- The full plan (about 70 trials plus quiet runs, with overheat cool down) takes several hours across sittings.

**Neutral**:
- New env var `EVAL_KEY` on Render and in `apps/server/.env`; new `EVAL_URL` for the scripts.
- `PushPayload` grows two optional fields; `/api/health` gains `bootedAt`.
- `docs/evaluation/` becomes a committed results folder.

## Follow-up

- [ ] Feature 16 (defense demo) can reuse the runner's demo cycle mode as a rehearsal timer; decide there.
- [ ] If the receipt `fetch` turns out to be dropped on iOS during the dry run (task 13), fall back to the accepted `push_sends.sent_at` as the iPhone end and state it as a limitation in the report.
- [ ] Update the low output `method` default after the spec 0008 desk calibration settles how you cause it.
