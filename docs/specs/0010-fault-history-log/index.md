# 0010. Fault history log

**Date**: 2026-12-04
**Status**: In Progress

## Summary

The History tab lists every fault the system has seen, real or demo, newest first, grouped under day headers (Today, Yesterday, then the date). Each fault is one slim row with its title, when it started, when it cleared and how long it lasted, in the same colours as the alert card; tapping a row opens the existing fault page, which gains a short list of details (times, worst value, whether the push was delivered). The list updates live from the stream you already have, loads older faults with a "Load more" button, and has a "Show demo faults" switch so you can show the committee a real only history. No database change: the server adds the one list route spec 0002 already defined.

## Requirements

**User stories**:
- As the panel owner, I want to see every past fault with its start and clear times, newest first, so that I know what went wrong and for how long.
- As the person defending the project, I want to hide demo faults with one switch, so that I can show the committee only what the real sensors caught.
- As the person defending the project, I want a new fault to appear in History while I'm looking at it, and turn calm when it clears, so that the history visibly follows the board during the demo.
- As the author of the results chapter, I want each fault's detection time, clear time, worst value and push delivery in one place, so that I can read off the numbers for the evaluation.

**Acceptance criteria** ("the phone's local day" means the device's own clock and time zone; "row" means one `HistoryRow`):

- **AC-1**: List route. `GET /api/faults` returns `FaultPage { items, nextCursor }` (spec 0002), newest first by `id`, every fault type (`offline` included) and open faults included. `limit` defaults to 30, max 100. `cursor` is exclusive (only ids below it). `nextCursor` is the last item's id when older rows exist, else `null`. `demo=false` returns only real faults, `demo=true` only demo faults, no `demo` returns both. A bad query (`limit=0`, `cursor=abc`, `cursor=0`, `demo=maybe`) returns 422 `{ ok: false, error: 'invalid_body', issues }`, the same shape the `:id` route uses, with each issue's `path` taken from the Zod issue (`['limit']`, `['cursor']`, `['demo']`). Items are mapped to `FaultDto` by the same row mapper `faultDetail` already uses.
- **AC-2**: Screen. `/history` shows the History screen with the History tab active. It is a child of the shared live layout, so moving between Live, 3D panel and History never reconnects the stream, and a newly opened fault is still announced once (spec 0007, AC-9). The first page (30 faults) shows newest first.
- **AC-3**: Row. Each row shows the severity icon (the back to normal icon once cleared), the fault title (`faults.<type>.title`), and one meta line: cleared reads "Started 14:02 · cleared 14:07 · lasted 5 min"; open reads "Started 14:02 · ongoing" with no duration. Colours follow the card's `faultTone` (critical, warning, cleared calm). A demo fault, open or cleared, always has the dashed border and the "Demo ·" prefix (spec 0009 follow-up). When the clear falls on a later local day than the start, the clear time carries its date ("cleared 3 Dec 00:14"; the year is added only when it differs from the start's). The meta line is built from the keys `history.started`, `history.cleared`, `history.lasted` and `history.ongoing`, joined with " · ", each time and duration inside `<bdi>`, and preceded by `fault.demoPrefix` and " · " for a demo fault. The whole row is one link to `/faults/<id>`, at least 44 px tall; its accessible name is the full visible text (demo prefix, title, meta line) and the icon is `aria-hidden`.
- **AC-4**: Day groups. Rows are grouped by the phone's local day of `openedAt`: a group is a run of rows next to each other in `id` order with the same local year, month and day (in the rare case of an offline fault stamped a few milliseconds out of `id` order across midnight, a day header may repeat; accepted). Headers read "Today" or "Yesterday" by comparing local year, month and day with `now` and with `now` moved back one calendar day (`setDate(getDate() − 1)`, safe across daylight saving), else the date from `formatShortDate` ("2 Dec 2026"). `now` is a parameter of the pure helpers, not read inside them. Headers are headings (`h2`) and stick to the top of the page (`sticky top-0` with the background colour; the document scrolls, `AppShell` sets no `overflow`).
- **AC-5**: Load more. While `nextCursor` is not null, a "Load more" button sits after the last row and fetches the next 30 by cursor, appending them (into the right day groups). While it loads, the button is disabled and reads "Loading…". When `nextCursor` is null the button is gone. A failed page (`isFetchNextPageError`) keeps every row already shown and turns the button into "Try again". Every page fetch, first or later, uses the same rules as AC-9: the `WAKE_TIMEOUT_MS` abort signal combined with the query's own, and up to 3 retries for errors other than 4xx with TanStack's default delay.
- **AC-6**: Demo switch. A "Show demo faults" `Switch` sits above the list, on by default. Turning it off reloads the list from the first page with `demo=false`; turning it on reloads without `demo`. The choice is saved on the phone (`localStorage`, key `solar.history.showDemo`, `"true"` or `"false"`) and read on the next visit; a missing or unreadable value means on. It is read once, in a lazy `useState` initializer, and both the read and the write sit in `try`/`catch` (Safari private mode throws on write; then the switch still works for the visit). Other open tabs are not synced. The query key carries the server param, not the switch: `['faults', { demo: false }]` when off, `['faults', { demo: undefined }]` when on.
- **AC-7**: Live updates. Each `fault` SSE event (on open and on clear) invalidates `['faults']`, so the History list on screen refetches all its loaded pages (TanStack works out each later page's cursor again from the fresh data) while the rows already shown stay on screen: a new fault appears at the top and an ongoing row turns calm with its clear time and duration. In `useLive`'s `onEvent`, this invalidation runs before the early return that waits for the live snapshot, so no event is lost while the snapshot loads. The same invalidation runs when the stream reconnects and when the app comes back in front, as the snapshot's refetch already does (spec 0006). The History query sets `staleTime: Infinity` and `refetchOnWindowFocus: false`, so only these explicit refetches happen. The pages are flattened with duplicate `id`s dropped, as a guard.
- **AC-8**: Empty. With no faults, the screen shows an ok coloured icon, "No faults yet" and "Every fault the board reports will appear here." With the switch off and no real faults, it reads "No real faults" and "Demo faults are hidden." The switch stays visible in both.
- **AC-9**: Loading and error. The first load shows static skeleton rows (no animation) and a "Loading…" status, waiting up to the wake timeout the fault page uses (`WAKE_TIMEOUT_MS`), with up to 3 retries for errors other than 4xx. If it still fails (including an unexpected 4xx), it shows "Couldn't load the history" and a "Retry" button that loads again; the error screen and the empty screen are separate branches, so an error never reads as "No faults yet".
- **AC-10**: Detail. Tapping a row opens `/faults/<id>`. Once the fault has loaded, the fault page shows, under the card, a details list (`dl`, each label a `dt`, each value a `dd`, dates as "2 Dec 2026 · 14:02:07"): **Started** (`openedAt`); **Detected by the board** (`detectedAt`), or **Detected by the server** for `offline`, as one label; **Cleared** (date and time) or **Ongoing**; **Lasted** (cleared only); **Worst value** (`worstValue` against `limitValue`, through `formatValue`; left out for demo and `offline` faults, and without the limit part when `limitValue` is null); **Alert** ("Sent 14:02:07" from `pushSentAt`, or "Not delivered"). When the page was opened from a History row (router state `{ from: 'history' }`), its back button reads "Back to history" and calls `navigate(-1)`, so the loaded pages and the scroll position come back; after a reload or when opened from a push (no state), it reads "Back to live" as today.
- **AC-11**: Durations. The shared `formatDuration` gains a day unit: from 24 h it reads "2 d 3 h", with parts floored, minutes dropped, and a zero hour part dropped (exactly 24 h reads "1 d"), at most two units, Western digits, in both languages. `TimeStrings` gains a required `d` and both locales a `time.d` key; every caller (server `push/text.ts`, app `fault-text.tsx`) is updated in the same commit. The card, the push and History all use it, so a duration reads the same everywhere.
- **AC-12**: Language and showcase. Every new string exists in `packages/shared/locales/en.json` and `ar.json` (the locale parity test passes); layout uses logical utilities, so the row, headers and switch mirror in Arabic. `/ui` shows `HistoryRow` in every tone (critical, warning, cleared, demo open, demo cleared, cleared on a later day), a day header, the empty, loading and error states, in both languages.

## Decision

**Chosen option**: a compact `HistoryRow` list, grouped by local day, paged with a "Load more" button, refetched on each stream fault event, with a remembered demo switch; details live on the existing fault page.

Build the History screen as one more child of the shared live layout, reading `GET /api/faults` through a TanStack `useInfiniteQuery`, refetching it on each SSE `fault` event, and extend the fault page with a details list.

**Implementation skills**: `hono` (`honojs/skills`, `.claude/skills/hono/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.claude/skills/tailwind-4-docs/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`) · `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`)

## Feature design

**Design source**: the existing `apps/web/design.md` tokens and components (FaultCard tones, `Switch`, `Button`, `StatusBadge`, skeleton). No new visual direction, no images.

**Data model sketch**: no change. History reads the `faults` table of spec 0002 (`id` bigint identity PK, `type`, `demo`, `trigger_value`, `limit_value`, `worst_value`, `detected_at`, `opened_at`, `push_sent_at`, `cleared_at`). Paging uses the primary key (`id < cursor order by id desc limit n + 1`), so no new index. The switch choice lives only in the phone's `localStorage`. No migration in this feature.

**State transitions**: none new. A row's look follows the fault's own lifecycle from spec 0002 (open → cleared), as delivered by the list and by `fault` events.

**Component inventory**:

| Piece | Where | New or existing |
|---|---|---|
| `HistoryPage` (`/history`) | `apps/web/src/history/history-page.tsx` | new |
| `useHistory` (infinite query, switch, `localStorage`) | `apps/web/src/history/use-history.ts` | new |
| Pure helpers: `flattenPages` (drops duplicate ids), `groupByDay(faults, now)`, `dayLabel(day, now)`, `historyMeta` | `apps/web/src/history/history-model.ts` | new, unit tested |
| `formatShortDate(iso, language, withYear)` (`Intl.DateTimeFormat`, `en-GB` or `ar`, `numberingSystem: 'latn'`, day, short month, optional year) | `apps/web/src/ui/format.ts` | new, beside `formatClock` |
| `HistoryRow` | `apps/web/src/ui/history-row.tsx` | new, in `/ui` |
| `FaultDetails` (the details list) | `apps/web/src/alerts/fault-details.tsx` | new, under `FaultCard` on `FaultPage` |
| `Switch`, `Button`, `AppShell`, skeleton, `faultTone`, `formatClock` | `apps/web/src/ui/` | existing |
| `formatDuration` (+ day unit) | `packages/shared/src/text/text.ts` | existing, extended |
| `listFaults` route and store method | `apps/server/src/faults/routes.ts`, `readings/store.ts`, `readings/memory-store.ts` | new |

**Page composition** (top to bottom): header (status badge, language button, as the other tabs) → "Show demo faults" switch row → day groups (sticky `h2` header, then rows) → "Load more" button → floating tab bar.

**API surface** (all from spec 0002; only the list route is new code):

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/faults` | GET | `cursor?: number` (exclusive), `limit?: 1 to 100` (30), `demo?: 'true' \| 'false'` (`FaultsQuerySchema`) | `FaultPage { items: FaultDto[], nextCursor: number \| null }` newest first by id | none (public, spec 0002) | 422 `invalid_body` with issues |
| `/api/faults/:id` | GET | `id` | `FaultDetail` | none | 404 (existing) |
| `/api/stream` | GET (SSE) | none | `fault` events trigger a History refetch (existing) | none | none |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| List route | items, order, `nextCursor` | `faults` rows `order by id desc`, `limit + 1` fetched; `nextCursor` = id of item `limit` when an extra row came back, else null |
| List route | demo filter | `FaultsQuerySchema.demo` (`z.stringbool`), mapped to `where demo = <value>` when present |
| Row | title | locale key `faults.<type>.title` |
| Row | icon and colours | `faultTone(fault)` and `icons[severity]` / `icons.backToNormal` (spec 0004) |
| Row | dashed border, "Demo ·" | `fault.demo` (any lifecycle state) |
| Row | "Started" time | `openedAt` through `formatClock` (device local time, 24 h) |
| Row | "cleared" time and its optional date | `clearedAt` through `formatClock`; date added when its local day differs from `openedAt`'s |
| Row | "lasted" | `clearedAt − openedAt` through shared `formatDuration` with the `time.*` strings |
| Row | "ongoing" | `clearedAt === null` |
| Day group | which group | the device's local calendar day of `openedAt` (`new Date(openedAt)` local fields) |
| Day header | "Today" / "Yesterday" | that day compared with the device's local today and today minus one, from `Date.now()` at render |
| Day header | date text | `formatShortDate(day, i18n.language, true)`: `Intl.DateTimeFormat` with `en-GB` or `ar` and `numberingSystem: 'latn'` (Western digits) |
| Row, details | clock times | existing `formatClock` (manual 24 h, so no `hourCycle` question) |
| Load more | whether shown, next cursor | `nextCursor` of the last loaded page |
| Switch | on or off | `localStorage['solar.history.showDemo']`, default on |
| Query | `demo` param and query key | switch on → left out, key `['faults', { demo: undefined }]`; switch off → `demo=false`, key `['faults', { demo: false }]` |
| Live update | new and cleared rows | refetch of the loaded pages, triggered by each `fault` SSE event |
| Refetch | when | each `fault` event, plus the stream's existing `onReconnected` and the `visibilitychange` handler in `useLive` |
| Detail | Started, Detected, Cleared, Lasted | `openedAt`, `detectedAt`, `clearedAt`, `clearedAt − openedAt`, shown as `formatShortDate(…, true)` · `formatClock(…, true)` |
| Detail | "by the board" vs "by the server" | `type === 'offline'` (spec 0002: offline `detected_at` comes from the server's timer) |
| Detail | worst value and limit | `worstValue`, `limitValue`, `metricUnit` through shared `formatValue` |
| Detail | alert line | `pushSentAt` (null = "Not delivered", spec 0002's meaning) |
| Detail | back target | router `location.state.from === 'history'`, set by the row link |
| Durations | day unit | `durationParts` extended: ≥ 24 h → `{ d, h }` floored, zero `h` dropped; new `time.d` key in both locales |
| Strings | every new label | keys in `packages/shared/locales/{en,ar}.json`: `history.showDemo`, `.started`, `.cleared`, `.lasted`, `.ongoing`, `.today`, `.yesterday`, `.loadMore`, `.tryAgain`, `.error`, `.retry`, `.empty.title`, `.empty.body`, `.emptyReal.title`, `.emptyReal.body`; `fault.details.started`, `.detectedBoard`, `.detectedServer`, `.cleared`, `.ongoing`, `.lasted`, `.worst`, `.worstNoLimit`, `.alert`, `.alertSent`, `.alertNone`; `actions.backToHistory`; `time.d`. Times, values and durations inside `<bdi>` |

**Key invariants**:
- History never invents or patches a fault: every row comes from the list route, and the flattened list never holds two rows with the same `id`.
- Rows stay in newest first order by `id` across pages.
- With the switch off, no demo row is ever shown (the server filters every page).
- History refetches never wait on the live snapshot: a `fault` event refreshes History even while the snapshot is still loading.
- Grouping and every time on screen use the phone's local time; the server sends UTC ISO strings only.
- A failed later page never removes rows already shown.
- `formatDuration` stays one shared function, so the card, the push and History never disagree.

**Security model**: unchanged from spec 0002. The list is public to anyone with the link, read only, and holds no personal data (fault types, values and times). `limit` is capped at 100, so one request can't pull the whole table. Rate limiting is not added here; it stays the same as the other public read routes (see Follow-up).

**Configuration required**: none. No new environment variables or credentials.

**Failure handling**:
- Server asleep (Render free): the first load waits up to `WAKE_TIMEOUT_MS` behind the skeleton, then retries up to 3 times, then the error with Retry (AC-9).
- Stream drop: rows stay; on reconnect all loaded pages refetch, so a fault that opened and cleared while the stream was down appears correctly (AC-7).
- Any `fault` event, whatever the fault: History refetches, so the server stays the single source of truth (a demo fault with the switch off simply doesn't come back).
- A new fault between page loads or refetches: cursor paging by id never skips a row, because new faults get higher ids and TanStack derives each later cursor from the fresh page before it; `flattenPages` drops any duplicate id as a guard.
- Screen open across midnight: headers use the time of the last render; the next refetch or app focus redraws them. Accepted, not handled further.
- Corrupt `localStorage` value: treated as on (AC-6). `localStorage` unavailable (private mode): the switch still works for the visit, it just isn't remembered.

**Critical test scenarios**:
- Happy path: with the fake board running the demo scenario, History shows each demo step as a dashed row, newest first under "Today", each turning calm with a duration as the next step starts; tapping one opens its fault page with the details list and "Back to history", verifies **AC-2**, **AC-3**, **AC-4**, **AC-7**, **AC-10**
- Paging: 75 faults seeded in the memory store; the route returns 30, 30, 15 with `nextCursor` 46, 16, null; the screen shows "Load more" twice then no button, verifies **AC-1**, **AC-5**
- Filter: `GET /api/faults?demo=false` returns no demo rows (closes the open step in spec 0009 `verify.md`); switch off hides demo rows and a live demo event adds nothing; reload keeps it off, verifies **AC-1**, **AC-6**, **AC-7**
- Failure: server stopped on first load shows the skeleton, then "Couldn't load the history" and Retry; stopped during "Load more" keeps rows and shows "Try again", verifies **AC-5**, **AC-9**
- Bad input: `limit=0`, `cursor=abc`, `demo=maybe` each return 422 `invalid_body`, verifies **AC-1**
- Pure helpers (Vitest): `groupByDay` and `dayLabel` with a fixed `now` across midnight and a daylight saving change; `flattenPages` drops a duplicate id; `formatDuration` 24 h → "1 d", 25 h 30 min → "1 d 1 h", 48 h → "2 d", verifies **AC-4**, **AC-7**, **AC-11**
- Live: a `fault` event sent before the live snapshot has loaded still refreshes History (the `useLive` early return bug), verifies **AC-7**
- Auth: none to deny, the route is public by spec 0002; a POST to `/api/faults` returns 404, verifies **AC-1**

## Build plan

Tracer Bullet: one thin thread from the database to a tappable row first, then thicken.

1. **Thin thread**. Add `listFaults({ cursor, limit, demo })` to the store type, the Drizzle store and the memory store; add `GET /api/faults` on `faultRoutes` with `FaultsQuerySchema` and the 422 shape; Vitest integration tests through `app.request` (paging, filter, bad query). In the app, add the `/history` route under `LiveLayout`, a `useInfiniteQuery` (key `['faults', { showDemo }]`) for the first page, and a plain `HistoryRow` linking to `/faults/<id>`. Satisfies **AC-1**, **AC-2**
2. **Row and groups**. Finish `HistoryRow` (tones, dashed demo, meta line, clear date on a later day, 44 px link, accessible name) and `groupByDay` / `dayLabel` with sticky `h2` headers; add both to `/ui`. Satisfies **AC-3**, **AC-4**, **AC-12**
3. **Durations**. Extend `durationParts` / `formatDuration` with the day unit and `time.d` in both locales; update the shared tests. Satisfies **AC-11**
4. **Paging and states**. "Load more" with its loading and "Try again" states; empty states (with and without the switch); skeleton, wake timeout, retries, error with Retry. Satisfies **AC-5**, **AC-8**, **AC-9**
5. **Demo switch**. The switch row, `localStorage` read and write, the `demo=false` param through the query key. Satisfies **AC-6**
6. **Live updates**. In `useLive`'s `onEvent`, invalidate `['faults']` on each `fault` event before the snapshot early return; invalidate it alongside the snapshot on reconnect and on `visibilitychange`; `staleTime: Infinity`, `refetchOnWindowFocus: false` and `flattenPages` on the History query. Satisfies **AC-7**
7. **Fault page details**. `FaultDetails` under the card, the row link passing `state: { from: 'history' }`, the back button choosing History or Live. Satisfies **AC-10**
8. **Strings and prove it**. All new keys in `en.json` and `ar.json`; check Arabic RTL on `/ui` and the real screen; run the fake board `demo` scenario against the local server and app and walk the critical scenarios; tick the History step in spec 0009 `verify.md`. Satisfies **AC-2** to **AC-12**

## Consequences

**Positive**:
- The evaluation and defense get one place to read every fault's times, worst value and push delivery.
- No schema change and no new dependency: it reuses spec 0002's routes, the live stream, and the design system.
- The 0009 verify step (`?demo=false`) can finally be checked.

**Negative / tradeoffs**:
- Each fault open and clear costs one refetch of the loaded History pages (about 2 small requests per fault, more after a long scroll), and a new row appears one round trip after the event rather than instantly; fine at this data size.
- `useLive` gains one line that touches History's cache; it must stay ahead of the snapshot early return.
- Day headers can be stale if the screen stays open across midnight with no event or focus change.
- Changing `formatDuration` changes the text of very long faults on the card and push too ("26 h 5 min" becomes "1 d 2 h").

**Neutral**:
- `/history` joins the live layout, so the History screen also keeps the stream open while it is showing.
- New folder `apps/web/src/history/`, as `apps/web/AGENTS.md` already anticipates.

## Follow-up

- [ ] Rate limiting for the public read routes (snapshot, stream, faults) is still not designed anywhere; worth a small decision before the app is shared widely.
- [ ] Feature 15 (fault detection evaluation) can rerun its numbers from `GET /api/faults?demo=false` plus the fault page details; confirm that's enough when it is designed.
- [ ] `/sync` after the build: add `history/` to `apps/web/AGENTS.md` key files and this spec to its related specs.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
