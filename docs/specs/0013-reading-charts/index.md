# 0013. Reading charts

**Date**: 2026-12-05
**Status**: In Progress

## Summary

A new Charts tab shows four stacked charts (voltage, wattage, temperature, light) over the last 1 hour, 6 hours, 24 hours or 7 days, all on one shared time axis. Each fault appears as a shaded band on the chart it belongs to, so you can tap it to open the fault, and a dashed line marks the board's current limit. The server shrinks the 5 second readings into at most 240 time buckets (an average plus the lowest and highest value in each), so a phone draws them without lag. The 1 hour view keeps moving with the live stream, and dragging a finger across the charts reads exact values at any moment. No database change: one new read route, and the charts are drawn as plain SVG with two small d3 helper libraries.

## Requirements

**User stories**:
- As the panel owner, I want to see voltage, wattage, temperature and light over recent hours, so that I understand how the panel behaved, not only how it is right now.
- As the person defending the project, I want each fault marked on the chart of the value that caused it, next to its limit line, so that the committee sees why the system raised it.
- As the person defending the project, I want the 1 hour chart to move live during the demo and to read exact values by dragging a finger, so that cause and effect show across all four charts at once.
- As an Arabic reader, I want the Charts screen in Arabic with time still running left to right, so that it reads like any time chart.

**Acceptance criteria** (the contract, each criterion is IDed and independently checkable):

- **AC-1**: Series route. `GET /api/readings/series?range=<range>` with `range` one of `1h`, `6h`, `24h`, `7d` returns `ReadingSeries`. `to` is the server clock's now (`deps.clock()`), `from` is `to` minus the range, rounded up to the next bucket boundary (counted from the Unix epoch), so the first bucket is always whole and there are at most 240 buckets. Readings with `from ≤ received_at ≤ to` (inclusive both ends; nothing can be stamped after `to`) are grouped by `date_bin(<bucket>, received_at, '1970-01-01 00:00:00+00')` with bucket 15 s (`1h`), 90 s (`6h`), 360 s (`24h`), 3600 s (`7d`). Only buckets that hold at least one reading are returned, oldest first, each as `{ t, n, voltageV, wattageW, tempC, lightPct, darkShare }`: `t` is the bucket start as an ISO UTC string (`Date#toISOString()` on the driver's value), `n` the reading count (cast to int in SQL, since `count(*)` is a bigint), each metric `{ avg, min, max }` rounded in JS to that unit's `UNIT_DECIMALS` except light, which charts at 1 decimal; wattage is computed per reading as `voltage_v × current_a` and its avg, min and max are taken over that product (never `min(V) × min(A)`); `darkShare` is the fraction (0 to 1, 2 decimals) of readings with `dark` set. Real and demo readings are both included. A missing or unknown `range` returns 422 `{ ok: false, error: 'invalid_body', issues }` with the issue path `['range']`, the same shape `GET /api/faults` uses.
- **AC-2**: Faults in the window. The same response carries `faults`: every fault of any type (`offline` and demo included) with `opened_at ≤ to` and (`cleared_at` null or `cleared_at ≥ from`), mapped to `FaultDto` by `toFaultDto` (`apps/server/src/readings/dto.ts`), oldest first by `opened_at`. At most 200 are returned: every open fault in the window always, then the most recent cleared ones by `opened_at` up to 200 in total; `faultsTruncated` is `true` only when more existed; the app then shows the note "Showing the latest 200 faults".
- **AC-3**: Charts tab. A fourth tab, Charts (lucide `ChartLine` icon), opens `/charts` inside the live layout; the tab bar order is Live, Panel, History, Charts. The screen shows a range picker (`SegmentedControl`: four `<button aria-pressed>` labelled 1 h, 6 h, 24 h, 7 d) and below it four stacked charts in this order: voltage, wattage, temperature, light. Each chart's header shows the metric name and a value through `formatValue` with its unit: on 1 h the live snapshot's current reading (so it does not flicker while the newest bucket fills), on 6 h, 24 h and 7 d the last point's average; `—` when there is no value. While the board is offline (snapshot `board.online` false), a small "Updated HH:mm" note (the series `to`) sits under the range picker.
- **AC-4**: Remembered range. The tab opens on `1h` the first time. A picked range is saved on the phone (`localStorage`, key `solar.charts.range`, the range string) and read once in a lazy `useState` initializer on the next visit; a missing, unknown or unreadable value means `1h`. Read and write sit in `try`/`catch` (the picker still works for the visit when storage throws). The TanStack query key is `['series', range]`.
- **AC-5**: Lines, gaps and axes. Each chart draws the bucket averages as a line and the min to max values as a faint area behind it. All four charts share one x domain `[from, to]` and the same ticks. Where two neighbouring points are more than one bucket apart, the line and area break (no line is drawn across the gap); a point with no neighbour on either side draws as a dot. The y domain of light is fixed at 0 to 100 %; voltage and wattage start at 0 and run to the nice rounded `max(highest max, limit)`, falling back to 0 to 1 when there is neither data nor a limit; temperature is the nice rounded `[min(lowest min, limit), max(highest max, limit)]` with 5 % padding, widened by 1 °C each way when that span is zero, and falling back to 0 to 60 °C with neither data nor limit (a null or absent limit simply drops out of the `min`/`max`). Values outside the domain (a negative wattage from a noisy current, say) are clamped to its edge. Time runs left to right in both languages (each plot `<svg>` carries `dir="ltr"`). Ticks come from `scaleTime().ticks(4)`, thinned by taking every second tick while there are more than 5. Each tick `Date` is turned into an ISO string and labelled in device local time: `HH:mm` (`formatClock(iso)`) on 1 h, 6 h and 24 h, the short date (`formatShortDate(iso, i18n.language, false)`) on 7 d, Western digits.
- **AC-6**: Fault bands. Each fault in `faults` draws a band across the full chart height from `max(openedAt, from)` to `min(clearedAt ?? end, end)`, where `end` is the x domain's right edge (`max(to, now)` on 1 h, the series `to` on the other ranges): overheat on temperature, low output on wattage, panel cut on voltage, shading on light (the mapping follows `faultSpec(type).metric`, in an exhaustive `switch` with a `never` check), and `offline` on all four charts in the offline badge tone. Board faults use their severity tone (critical or warning) at low opacity whether open or cleared. A demo fault also has a dashed edge. The band is drawn at least 2 px wide; its tap area is at least 44 px wide, centred on the band. Bands draw in `openedAt` order, so a later fault sits on top and wins the tap where tap areas overlap. Each band is one `<a href="/faults/<id>">` whose accessible name is the demo prefix when demo, the fault title, and "started HH:mm, cleared HH:mm" or "started HH:mm, ongoing" (each time with its short date on 7 d); it shows the 2 px focus ring. An `offline` fault is one link: its band on the voltage chart (the top one) is the `<a>`, and the copies on the other three charts are `aria-hidden` shapes that are not focusable but navigate on tap like the link. Opening a fault from Charts passes router state `{ from: 'charts' }`, and the fault page's back button then reads "Back to charts" and calls `navigate(-1)` (as spec 0010 does for History).
- **AC-7**: Limit lines. Each chart draws its limit as a dashed horizontal line in the `muted-foreground` token, labelled just above the line at the top end corner of the plot ("Limit 60 °C"): voltage from `pc`, wattage from `lo`, temperature from `ot`, light from `sh`, read from the live snapshot's `board.limits`. When `limits` is null or the key is absent, that chart has no line. A `board` event that changes `limits` moves the line without a refetch.
- **AC-8**: Night. On the light chart, each run of neighbouring points with `darkShare ≥ 0.5` gets a subtle full height background, and a "Night" legend item appears under the light chart when the range holds at least one such run. The background is decorative (`aria-hidden`); the legend is text.
- **AC-9**: Live on 1 h. While the 1 h range is cached, each SSE `reading` event folds into `['series', '1h']`, app wide, in `handleLiveEvent` before its early return for a missing snapshot. The reading's bucket is `floor(receivedAt / 15 s) × 15 s`. A reading whose `id` was already folded, or whose bucket is older than the last point's `t`, is ignored. If the bucket equals the last point's `t`, that point is updated; otherwise a new point is appended. The cache keeps, beside each folded point, unrounded running sums (`sum` per metric and dark count) so the average never drifts from rounding; the displayed `avg` and `darkShare` are recomputed from them and `min ≤ avg ≤ max` holds. `to` becomes the reading's `receivedAt`, and `from` becomes `to − 1 h` rounded up to the next 15 s boundary, the same rule as the server; points with `t < from` are dropped. While the 1 h view is shown, the x domain is `[right − 3600 s, right]` with `right = max(to, now)` and `now` from `useNow` ticking every 15 s, so the line drifts left even when no reading arrives. Every SSE `fault` event invalidates the `['series']` root (every cached range refetches when shown), and so does a stream reconnect. The 6 h, 24 h and 7 d ranges never fold readings; they use `staleTime` 60 s and `refetchInterval` 60 s while shown.
- **AC-10**: Reading values. Pressing and dragging sideways on any chart shows one vertical crosshair, snapped to the nearest existing point, through all four charts, and a readout above the charts with the point's time (`HH:mm:ss` on 1 h, `HH:mm` on 6 h and 24 h, short date plus `HH:mm` on 7 d) and, per metric, the average with its range ("12.4 V (12.1 to 12.6)"). Vertical page scroll still works over the charts (`touch-action: pan-y`). A tap outside the charts or a range change hides the crosshair; a page scroll does not. A press on a band whose horizontal movement stays under 8 px is a tap and opens the fault; once the horizontal movement passes 8 px the press is a crosshair drag, and the click that follows is cancelled (`preventDefault` in the capture phase on the chart group) so it never navigates. A press the browser takes for a vertical scroll (`pointercancel`) shows no crosshair. Keyboard: the four charts form one focusable group (`tabindex="0"`, `role="group"`, an `aria-label` that says to use the arrow keys); Left and Right step one point in time order in both languages, Home and End jump to the first and last point, Esc hides the crosshair. The readout sits in an `aria-live="polite"` region.
- **AC-11**: States. While the first load is pending, four `Skeleton` charts show and the loading text uses `role="status"`. With no points in the range, the axes, fault bands and limit lines still draw, and one message "No readings in this range yet" sits over the charts. When the request fails after the retries (`shouldRetry`, moved from `history/history-query.ts` to `apps/web/src/api.ts` so both features import it from there, each try wrapped in `WAKE_TIMEOUT_MS` as History does), an error message and a Retry button replace the charts and Retry refetches; a failed background refetch keeps the data already shown.
- **AC-12**: Speed. A worst case response (240 points and 200 faults) is at most 130 KB of JSON uncompressed, and the points alone at most 60 KB. The server logs one `series` line per request with `range`, bucket count, reading count and `ms`; on a warm Neon compute (not the first request after it sleeps) a 7 d request answers in under 1 s. Chart paths are computed once per series (memoised on the series and range), so moving the crosshair renders only the crosshair layer and the readout. On a real phone at 390 px, switching range and dragging the crosshair show no visible stutter (manual check in `/check verify`).
- **AC-13**: Language, accessibility, showcase. Every new string exists in `packages/shared/locales/en.json` and `ar.json` (the locale parity test passes). The page layout uses logical utilities and mirrors in Arabic, while each plot stays left to right. Every number with its unit sits in one `<bdi dir="ltr">`. Each chart `<svg>` has `role="img"` and an `aria-label` summary ("Temperature, last 1 hour, 41.2 to 64.2 °C"). No chart animates (no transition on lines or bands), so reduced motion needs nothing extra. The source scan test passes. `/ui` shows `SegmentedControl` and a chart in every state (lines with a gap and a dot, a critical, a warning, a demo and an offline band, a limit line, night, empty, loading, error, crosshair shown) in English LTR and Arabic RTL.

## Decision

**Chosen option**: Option 1: Bucketed series on read with Postgres `date_bin`, drawn as own SVG on `d3-scale` and `d3-shape`.

The server adds `GET /api/readings/series`, which buckets readings with one `date_bin` query and returns the faults in the window. The app adds a Charts tab that draws four stacked SVG charts with `d3-scale` (value to pixel mapping) and `d3-shape` (line and area paths), and folds live readings into the 1 h series.

**Implementation skills**: `hono` (`honojs/skills`, `.claude/skills/hono/`) · `neon-drizzle` (`neondatabase/ai-rules`, `.claude/skills/neon-drizzle/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.claude/skills/vercel-react-best-practices/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.claude/skills/tailwind-4-docs/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`)

Calls made in this spec (each with its runner up):
- **Faults travel in the series response**, not through a second call to `GET /api/faults`. One round trip, and the faults are filtered by the same window. Runner up: reuse `/api/faults`, which pages by id, not by time, so a 7 d window could need many pages.
- **Buckets aligned to the Unix epoch** (`date_bin` origin `1970-01-01 00:00:00+00`), so the app computes the same bucket for a live reading with one `floor`. Runner up: align to `from`, which shifts every bucket on each refetch and makes the live fold disagree with the server.
- **Only buckets that hold readings are sent**; the app finds gaps by spacing. Smaller payload and no invented zeros. Runner up: send every bucket with nulls, which is simpler to draw but up to 240 empty objects.
- **Demo bands always shown, styled as demo**, no separate switch. The charts are a picture of what happened; a dashed edge and the "Demo" prefix already tell them apart. Runner up: reuse History's `solar.history.showDemo` switch, which couples two screens.
- **Limit lines from the live snapshot**, not added to the series response. The snapshot already carries `board.limits` and `board` events keep it fresh. Runner up: put limits in the series, which goes stale between refetches.
- **`d3-scale` `scaleTime`** for x (local time ticks) and `scaleLinear().nice()` for y; ticks are formatted by the app's own `formatClock` and `formatShortDate`, never by d3's formatter, so digits and month names match the rest of the app.

## Feature design

**Data model sketch**:
No new table, column, index or migration. The route reads existing tables from spec 0002:
- `readings`: `received_at` (range filter, served by `readings_received_at_idx`), `voltage_v`, `current_a`, `temp_c`, `light_pct`, `dark`. Not read: `dust_pct`, raw counts, `fault_mask`, `demo`.
- `faults`: every column `FaultDto` needs, filtered on `opened_at` and `cleared_at` (served by `faults_opened_at_idx`).
- `board_state.limits`: read by the app through the existing snapshot, not by this route.

Retention stays 30 days (spec 0002, AC-9), so 7 d is always inside the kept data.

New shared types in `packages/shared/src/api/series.ts` (exported from the package index):

| Name | Shape |
|---|---|
| `CHART_RANGES` | `['1h', '6h', '24h', '7d'] as const`; `ChartRange` is its union |
| `CHART_RANGE_SPEC` | `Record<ChartRange, { rangeS, bucketS }>`: `1h` {3600, 15}, `6h` {21600, 90}, `24h` {86400, 360}, `7d` {604800, 3600} |
| `SeriesQuerySchema` | `z.object({ range: z.enum(CHART_RANGES) })` |
| `StatSchema` | `{ avg: number, min: number, max: number }` |
| `SeriesPointSchema` | `{ t: iso, n: int ≥ 1, voltageV: Stat, wattageW: Stat, tempC: Stat, lightPct: Stat, darkShare: number 0 to 1 }` |
| `ReadingSeriesSchema` | `{ range: ChartRange, bucketS: int, from: iso, to: iso, points: SeriesPoint[], faults: FaultDto[], faultsTruncated: boolean }` |
| `SERIES_FAULT_LIMIT` | `200` |
| `CHART_METRICS` | `['voltageV', 'wattageW', 'tempC', 'lightPct'] as const` |
| `chartOfFault(type)` | `ChartMetric \| 'all'`: exhaustive `switch` (`overheat` → `tempC`, `low_output` → `wattageW`, `panel_cut` → `voltageV`, `shading` → `lightPct`, `offline` → `'all'`) |
| `CHART_LIMIT_KEY` | `Record<ChartMetric, keyof Limits>`: `voltageV` → `pc`, `wattageW` → `lo`, `tempC` → `ot`, `lightPct` → `sh` |
| `API_ROUTES.series` | `'/api/readings/series'` |

**State transitions**:
Crosshair, in the app only: `hidden` → (drag past 8 px, or focus plus an arrow key) → `shown at point i` → (drag, arrow, Home, End) → `shown at point j` → (tap outside, Esc, range change, blur of the group) → `hidden`. When the points change under it (live fold or refetch), it keeps the same `t` if that point still exists, else it hides.

**API surface**:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/readings/series` | GET | `range`: `'1h' \| '6h' \| '24h' \| '7d'` (req, query string) | `ReadingSeries` (`range`, `bucketS`, `from`, `to`, `points[]`, `faults[]`, `faultsTruncated`) | none (public read, like the snapshot and `/api/faults`, spec 0001) | 422 `invalid_body` with path `['range']`; 500 through the central `onError` when the database fails |

Server pieces:
- `apps/server/src/charts/routes.ts`: `chartRoutes(deps)`, a Hono router with `.get('/')`, mounted as `app.route(API_ROUTES.series, chartRoutes(deps))`. It parses with `SeriesQuerySchema.safeParse(c.req.query())`, takes `now = deps.clock()`, calls `deps.store.readingSeries(range, now)` and logs the `series` line (AC-12).
- `apps/server/src/charts/series.ts` (pure): `seriesWindow(range, now) → { from, to, bucketS }`, `toSeriesPoint(row) → SeriesPoint` (rounding by `UNIT_DECIMALS`), `toReadingSeries(...)`.
- `readingSeries(range, now)` added to the `Store` type in `apps/server/src/readings/store.ts`; its two queries live in `apps/server/src/charts/series-query.ts` as builders (like `pruneReadingsQuery`): the bucket query (`date_bin(make_interval(secs => bucketS), received_at, timestamptz '1970-01-01 00:00:00+00')`, `count(*)`, `avg`/`min`/`max` per metric, `avg((voltage_v * current_a))` and its min and max, `avg(dark::int)`, `where received_at between from and to group by 1 order by 1`) and the fault query (`opened_at <= to and (cleared_at is null or cleared_at >= from)`, ordered open faults first, then `opened_at desc`, `limit 201`; a 201st row sets `faultsTruncated`, and the kept 200 are sorted by `opened_at` ascending). The driver is the pooled `pg` client in `db/client.ts`: `date_bin` comes back as a `Date`, `count(*)::int` as a number, `avg` as double precision and `min`/`max` over `real` columns as float32 values, all made exact by the JS rounding.

App pieces (`apps/web/src/charts/`, folder by feature):
- `charts-page.tsx`: range picker, crosshair readout, the four `ChartPanel`s, states.
- `chart-panel.tsx`: one SVG chart (area, line, dots, bands as links, limit line, night background, axis).
- `use-series.ts`: the TanStack query (`['series', range]`, `getJson(seriesPath(range), ReadingSeriesSchema, ...)`, `staleTime` Infinity for `1h`, and `staleTime` plus `refetchInterval` 60 s otherwise, `refetchOnWindowFocus: false`, `retry: shouldRetry`) plus the remembered range.
- `series-model.ts` (pure): `foldReading`, `snapFrom`, `splitSegments`, `yDomain`, `pickTicks`, `bandSpan`, `bandsFor(metric)`, `nightRuns`, `nearestPoint`, `chartSummary`. The 1 h cache entry is `ReadingSeries` plus a `folded` side record (`lastId`, and per folded point the unrounded sums and dark count), typed in this file.
- `apps/web/src/live/use-live.ts`: `useNow(active, intervalMs = 1000)` gains the interval parameter; the charts call it with `15_000`.
- `apps/web/src/api.ts`: `shouldRetry` and `MAX_RETRIES` move here from `history/history-query.ts` (History imports them from the new place).
- `range-store.ts` (pure, storage passed in): `readRange`, `writeRange`, key `solar.charts.range`.
- `apps/web/src/ui/segmented-control.tsx`: a reusable segmented control with a `/ui` showcase entry.
- `apps/web/src/live/use-live.ts`: `handleLiveEvent` also invalidates `['series']` on a `fault` event and folds a `reading` event into `['series', '1h']` when that query is cached; wherever the live edge refetches the snapshot after the stream reconnects, it also invalidates `['series']`.
- `apps/web/src/alerts/fault-page.tsx`: back button reads "Back to charts" for router state `{ from: 'charts' }`.

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Series route | `to` | server clock `deps.clock()` (spec 0002: every time comes from the server's Node clock) |
| Series route | `from` | derived: `to − CHART_RANGE_SPEC[range].rangeS`, rounded up to the next multiple of `bucketS` from the Unix epoch |
| Series route | `range` | query param, `SeriesQuerySchema` |
| Series route | `bucketS` | `CHART_RANGE_SPEC[range].bucketS`, decided in this spec |
| Series route | `points[].t` | `date_bin` over `readings.received_at`, origin the Unix epoch |
| Series route | `voltageV`, `tempC`, `lightPct` stats | `readings.voltage_v`, `temp_c`, `light_pct`, aggregated per bucket |
| Series route | `wattageW` stats | derived per reading: `readings.voltage_v × readings.current_a`, then aggregated |
| Series route | rounding | JS rounding to `UNIT_DECIMALS` per unit (`packages/shared`, spec 0002), except light at 1 decimal (decided here) |
| Series route | `points[].t` as ISO | the driver's `Date` through `toISOString()` |
| Series route | fault selection | open faults first, then the newest cleared by `opened_at`, up to `SERIES_FAULT_LIMIT` |
| Series route | `darkShare` | `avg(readings.dark::int)` per bucket, rounded to 2 decimals |
| Series route | `faults[]` | `faults` table, mapped by the existing `FaultDto` row mapper |
| Series route | `faultsTruncated` | derived: the fault query returned 201 rows |
| Charts page | range shown | `localStorage` `solar.charts.range`, else `'1h'` |
| Charts page | header value | 1 h: live snapshot `reading` (`voltageV`, `wattageW`, `tempC`, `lightPct`); other ranges: the last point's `avg`; through `formatValue` |
| Charts page | "Updated HH:mm" note | series `to`, shown while snapshot `board.online` is false |
| Charts page | tick positions | `scaleTime().ticks(4)`, thinned to at most 5 by `pickTicks` |
| Charts page | tick and band label language | `i18n.language` (react-i18next) |
| Charts page | tick and readout times | `points[].t` and `from`/`to`, shown in the device's local time zone (the phone's `Intl` default, as History does) |
| Charts page | fault band span | `faults[].openedAt`, `clearedAt`, else the domain's right edge (`max(to, now)` on 1 h, `to` otherwise); clamped to the domain |
| Charts page | fault band chart | `chartOfFault(fault.type)` |
| Charts page | fault band tone | `fault.severity`, `fault.demo`, the existing `faultTone` and offline badge tone (spec 0004) |
| Charts page | limit line value | live snapshot `board.limits[CHART_LIMIT_KEY[metric]]` (spec 0002, kept fresh by `board` events) |
| Charts page | limit line label unit | the metric's unit through `formatValue` |
| Charts page | limit line colour | the `muted-foreground` token (spec 0004) |
| Charts page | night runs | `points[].darkShare ≥ 0.5` |
| Charts page | 1 h right edge `now` | the app clock, ticked every 15 s by `useNow` while the 1 h view is shown |
| Live fold | bucket of a reading | `floor(Date.parse(reading.receivedAt) / 15000) × 15000` |
| Live fold | reading values | SSE `reading` event `ReadingDto` (`id`, `voltageV`, `wattageW`, `tempC`, `lightPct`, `dark`) |
| Live fold | duplicate check | `folded.lastId` against `reading.id` |
| Live fold | running averages | `folded` sums and dark count per point, kept unrounded |
| Live fold | 1 h `from` | `to − 1 h`, rounded up to the next 15 s boundary |

**Key invariants**:
- The server and the live fold put a reading in the same bucket: both bucket on the Unix epoch with `CHART_RANGE_SPEC[range].bucketS`.
- `points` are strictly increasing in `t`, each `n ≥ 1`, and each stat holds `min ≤ avg ≤ max`; the fold keeps all three true.
- No line is drawn across a gap larger than one bucket; nothing is interpolated or filled with zeros.
- Every fault of every type has exactly one chart mapping (`chartOfFault` exhaustive `switch`, `never` check); `offline` maps to all four.
- The response holds at most 240 points and at most 200 faults.
- The server and the fold snap `from` the same way, so a 1 h series never holds a partial first bucket.
- A folded live point may differ from the server's value for the same bucket in the last decimal (the stream's `wattageW` is already rounded to 2 decimals); averages never drift, because they come from unrounded sums, and the next refetch replaces the point with the server's value.
- A reading is folded at most once (`id` check) and never into a bucket older than the last point.
- The route never writes.

**Security model**:
Public read with no auth, like the snapshot, the stream and `/api/faults` (spec 0001: anyone with the link may watch). The data is sensor values and fault times for one hobby panel; no personal data, no compliance scope. The input is one enum, validated by Zod, and the SQL is parameterised through Drizzle. The route does no rate limiting; see Follow-up.

**Configuration required**:
None. No new env var or secret. New app dependencies: `d3-scale`, `d3-shape`, `@types/d3-scale`, `@types/d3-shape` in `apps/web`.

**Critical test scenarios** (each maps to an acceptance criterion in ## Requirements):
- Happy path: the route returns a `ReadingSeries` that parses with `ReadingSeriesSchema` from a fake store, `snapFrom` and the fault ordering are unit tested in `series.ts`, and on the real board the Charts tab shows four charts for 1 h that move with each reading, verifies **AC-1**, **AC-3**, **AC-9**
- Bad input: `range=2h` and no `range` both return 422 with path `['range']`, verifies **AC-1**
- Gap: `splitSegments` breaks a series at a two bucket gap and turns a lone point into a dot, verifies **AC-5**
- Fold: `foldReading` updates the last point's running average, min, max and `darkShare` for a reading in the same bucket, appends for the next bucket, drops points before the snapped `from`, ignores a repeated `id` and an older bucket, and keeps an exact average over 720 folds, verifies **AC-9**
- Window: `snapFrom` gives the same `from` on the server and in the app, and a full 1 h series has at most 240 points, verifies **AC-1**, **AC-9**
- Bands: `bandSpan` clamps a fault opened before `from` and an open fault to now; `bandsFor` puts overheat only on temperature and offline on all four, verifies **AC-2**, **AC-6**
- Domains: `yDomain` keeps light at 0 to 100, starts voltage at 0, widens temperature to include the limit, falls back with no data and no limit, and widens a flat temperature series; `pickTicks` never returns more than 5, verifies **AC-5**, **AC-7**
- Remembered range: `readRange` returns `1h` for a missing, unknown or throwing store and the saved range otherwise, verifies **AC-4**
- Failure case: with the server asleep, the page shows loading, then the charts after the wake; with the server down, the error and Retry show, verifies **AC-11**
- Auth/permission: not applicable; the route is a public read by design (spec 0001).

## Build plan

Tracer Bullet: first one thin thread from the database to one chart on the phone, then thicken it.

1. **Thin thread.** In `packages/shared`: `series.ts` with every name in the shared types table, exported, plus `API_ROUTES.series`. In the server: `series-query.ts` (both query builders), `series.ts` (pure window and mapping), `readingSeries` on `Store`, `chartRoutes` mounted, the `series` log line, and Vitest route tests through `app.request` with a fake store (valid ranges, `range=2h`, no `range`). In the app: add `d3-scale` and `d3-shape`, the `charts` tab key and `ChartLine` icon in `tab-items.ts`/`icons.ts`, the `/charts` route under `LiveLayout`, `shouldRetry` moved to `api.ts`, `use-series.ts` fixed to `1h`, and one temperature `ChartPanel` drawing the average line on the shared x axis. Proven against the fake board. Satisfies **AC-1**, **AC-3** (partly).
2. **Four charts.** All four `ChartPanel`s in order with headers, min to max area, `splitSegments` gaps and dots, `yDomain`, ticks, `dir="ltr"` plots; `SegmentedControl` in `ui/` with the four ranges; `range-store.ts` and the remembered range; unit tests for `splitSegments`, `yDomain`, `readRange`/`writeRange`. Satisfies **AC-3**, **AC-4**, **AC-5**.
3. **Faults, limits and night.** `faults` and `faultsTruncated` from the route, `chartOfFault`, `bandSpan`, `bandsFor`, bands as links with their tones, demo edge and 44 px tap area, "Back to charts" on the fault page; limit lines from `board.limits`; `nightRuns` and the Night legend; unit tests for `bandSpan`, `bandsFor`, `chartOfFault`, `nightRuns`. Satisfies **AC-2**, **AC-6**, **AC-7**, **AC-8**.
4. **Live.** `foldReading` with its `folded` sums and its unit tests; `handleLiveEvent` folds `reading` events into `['series', '1h']` before its snapshot early return and invalidates `['series']` on `fault` events and after a reconnect; `useNow` gains `intervalMs` and the 1 h view ticks every 15 s; `staleTime` and `refetchInterval` per range; the 1 h header reads the snapshot; the "Updated HH:mm" note. Proven with the fake board's `demo` scenario. Satisfies **AC-9**.
5. **Crosshair.** Pointer and keyboard handling, `nearestPoint` and its unit test, the readout in its `aria-live` region, the tap versus drag rule on bands, memoised paths so only the crosshair layer renders on move. Satisfies **AC-10**, **AC-12** (memoisation).
6. **States, language and showcase.** Loading, empty, error with Retry, the truncation note; every string in both locale files; chart `aria-label` summaries; `/ui` entries for `SegmentedControl` and every chart state in both directions; measure the 7 d payload and timing on the Neon dev branch and on a real phone. Satisfies **AC-11**, **AC-12**, **AC-13**.

## Consequences

**Positive**:
- The committee sees cause and effect: a temperature climb, the limit line it crossed, and the fault band it raised, on one screen, live during the demo.
- No schema change, no background job and no new service; the route is one aggregate query over an index that already exists.
- The chart is your own SVG on your own tokens, so it matches the Night tiles look, mirrors its page in Arabic, and keeps fault bands as real, focusable links.
- The app gains a reusable `SegmentedControl`.

**Negative / tradeoffs**:
- You own the chart code (axes, ticks, gaps, crosshair) instead of a library's; it is more code to write and test than dropping in a chart component.
- The 7 d query scans about 120k rows on every request. Fine for one board, but it is the heaviest public read and it keeps the Neon compute awake while someone looks at it.
- Limit lines show today's limits across the whole range; a limit that changed during the window is drawn at its current value (matters once adjustable limits, feature 13, ship).
- A 2 second spike survives as a bucket's max, but on 7 d it is one hour wide, so the time it happened is only known to the hour.
- Live fold points can differ from the server in the last decimal until the next refetch.
- A fourth tab makes each tab narrower at 390 px.

**Neutral**:
- Adds `d3-scale` and `d3-shape` (about 15 KB minified, before gzip) to the app bundle; they load with the app shell unless the Charts route is split out.
- Current (A) and dust are not charted.
- Spec 0002's open "charts route belongs to feature 12" is settled as `GET /api/readings/series`.

## Follow-up

- [ ] Stretch gate: scope row 12 says build only after the evaluation phase (rows 15 and 16) is done. Build step 1 alone gives a working temperature chart if time runs short.
- [ ] Rate limiting the public read routes (already in the scope's open items from spec 0010) now also covers `/api/readings/series`, the heaviest of them. A short server cache per range was considered and left out, since it adds module state the project rules keep to the SSE set and the offline timer.
- [ ] Agent Skill discovery for `d3-scale` and `d3-shape` was declined; flag for the `Declined:` line in `apps/web/AGENTS.md` (owned by `/sync`), along with the two new dependencies.
- [ ] If adjustable limits (feature 13) ship, consider keeping limit history so limit lines can follow the limit in force at each moment.
- [ ] A 30 d range fits the retention if wanted later (bucket about 3 h, about 240 points).

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
