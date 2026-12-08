# Verify: Reading charts · spec 0013 · updated 2026-12-05
_Steps derived from spec 0013 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
Run `corepack pnpm dev` with the fake board (`corepack pnpm --filter @solar/server fake-board`) or the real board, then open the app on a phone at 390 px.

- [ ] Open the app → the tab bar reads Live, Panel, History, Charts; tap Charts → `/charts` opens inside the live layout with the stream still connected → AC-3
- [ ] First visit → the 1 h button is pressed (`aria-pressed="true"`) and four charts show in order: voltage, wattage, temperature, light → AC-3, AC-4
- [ ] Pick 24 h, leave the tab, close and reopen the app → Charts opens on 24 h; set `localStorage['solar.charts.range'] = 'bogus'` and reload → it opens on 1 h → AC-4
- [ ] On 1 h, each chart header shows the live reading (same number as the Live tile); on 6 h it shows the last point's average; with no data it shows `—` → AC-3
- [ ] Stop the board for over 30 s → an "Updated HH:mm" note appears under the picker, and it goes away when readings return → AC-3
- [ ] Stop the board for 2 minutes, then restart it → the 1 h line breaks across the gap (no line drawn over it), and a single bucket on its own shows as a dot → AC-5
- [ ] Light's y axis runs 0 to 100 %; voltage and wattage start at 0; temperature's range includes the overheat limit line → AC-5, AC-7
- [ ] Switch the phone to Arabic → the page mirrors (picker and headers right to left), each plot still runs earliest left, latest right, and tick labels stay `HH:mm` in Western digits; on 7 d the ticks are short dates → AC-5, AC-13
- [ ] Heat the TMP36 past the limit → an overheat band appears on the temperature chart only, in the critical tone, crossing the dashed "Limit 60 °C" line; cover the LDR → a shading band on light in the warning tone → AC-6, AC-7
- [ ] Press the demo button → its band has a dashed edge, and its accessible name starts with "Demo" (VoiceOver or TalkBack) → AC-6
- [ ] Unplug the ESP32 for over 30 s → an offline band shows on all four charts; only the voltage one is focusable with Tab; tapping the band on any chart opens the same fault → AC-6
- [ ] Tap a fault band → the fault page opens and its back button reads "Back to charts"; tap it → you are back on Charts on the same range → AC-6
- [ ] Change the limit in the Uno sketch and reflash → the dashed line moves on the next `board` event without a refetch (Network tab shows no new `/series` request) → AC-7
- [ ] Cover the LDR until `dark` is set for a few minutes → a soft background shows behind those minutes on the light chart, and a "Night" legend appears under it → AC-8
- [ ] Watch 1 h for one minute with the board running → the newest point updates every 5 s without a `/series` request; with the board stopped the line still drifts left every 15 s → AC-9
- [ ] Trigger a fault → every chart range refetches its bands when shown (Network: one `/series` per range you open afterwards) → AC-9
- [ ] On 6 h → a `/series?range=6h` request repeats every 60 s while the tab is open, and stops when you leave → AC-9
- [ ] Press and drag sideways across a chart → one crosshair shows through all four charts and snaps to points; the readout shows `HH:mm:ss` and "12.4 V (12.1 to 12.6)" per metric → AC-10
- [ ] Scroll the page up and down over the charts → it scrolls and no crosshair appears; drag sideways starting on a band → the crosshair shows and the fault page does not open → AC-10
- [ ] Tap outside the charts → the crosshair hides; change the range → it hides → AC-10
- [ ] Tab to the chart group, press Right, Left, Home, End, Esc → the crosshair steps, jumps to the first and last point, then hides; in Arabic, Left still moves earlier → AC-10
- [ ] Stop the server → reload Charts: four skeleton charts and the loading text, then the error and Retry after the retries; start the server and tap Retry → the charts load → AC-11
- [ ] Pick a range with no readings (new database branch) → axes, bands and limit lines draw with "No readings in this range yet" over them → AC-11
- [ ] On a real phone at 390 px, switch ranges and drag the crosshair on 7 d → no visible stutter → AC-12
- [ ] Open `/ui` in dev, in English and Arabic → the SegmentedControl, a full chart (gap, dot, critical, warning, demo and offline bands, limit lines, night, crosshair), empty, loading and error show in both directions → AC-13

## Value sourcing (one step per row of the spec's table)
- [ ] `to` comes from the server clock: compare `to` in the response with the server log time of that request (not the phone clock; set the phone 5 minutes off and it still matches the server) → AC-1
- [ ] `from` is `to − range`, rounded up to the bucket: for 1 h at `to = 10:00:07`, `from` is `09:00:15`; for 7 d it sits on a whole hour → AC-1
- [ ] `range` is validated: `/api/readings/series?range=2h` and no `range` both answer 422 with path `['range']` → AC-1
- [ ] `bucketS` follows the table: 15, 90, 360, 3600 for 1 h, 6 h, 24 h, 7 d → AC-1
- [ ] `points[].t` sits on epoch aligned buckets: every `t` on 1 h ends in `:00`, `:15`, `:30` or `:45` seconds → AC-1
- [ ] Voltage, temperature and light stats match the readings: pick one bucket and compare with `select avg(temp_c), min(temp_c), max(temp_c)` over the same 15 s in Neon → AC-1
- [ ] Wattage is taken per reading: in a bucket where V and A move apart, `wattageW.min` equals `min(voltage_v * current_a)`, not `min(V) × min(A)` → AC-1
- [ ] Rounding: voltage and wattage have 2 decimals, temperature 1, light 1 → AC-1
- [ ] `t` is ISO UTC (ends in `Z`) and shows in device local time on the ticks; change the phone's time zone → ticks move, the data does not → AC-1, AC-5
- [ ] Fault selection: with more than 200 faults in 7 d, every open fault is still present, `faultsTruncated` is `true`, and the note "Showing the latest 200 faults" shows → AC-2
- [ ] `darkShare` is the dark fraction: a bucket with 2 of 3 dark readings shows `0.67` → AC-1
- [ ] `faults[]` match the History list for the same window (same ids, same times) → AC-2
- [ ] `faultsTruncated` is `false` with exactly 200 faults in the window → AC-2
- [ ] Range shown comes from `solar.charts.range`, else 1 h (step above) → AC-4
- [ ] Header value: on 1 h it equals the snapshot reading; on 24 h it equals the last point's `avg` in the response → AC-3
- [ ] "Updated HH:mm" shows the series `to` in local time, only while the board is offline → AC-3
- [ ] Ticks: never more than 5 per chart at 390 px on any range → AC-5
- [ ] Tick and band label language follows the language button (switch it and the 7 d month names change) → AC-5
- [ ] Band span: a fault opened before `from` starts at the left edge; an open fault runs to the right edge (`max(to, now)` on 1 h) → AC-6
- [ ] Band chart follows `chartOfFault`: low output on wattage, panel cut on voltage → AC-6
- [ ] Band tone follows severity, demo and offline (critical red, warning amber, offline in the badge's colours) → AC-6
- [ ] Limit value comes from the snapshot's `board.limits` (`pc`, `lo`, `ot`, `sh`); with `limits` null, no line draws → AC-7
- [ ] Limit label unit comes from `formatValue` ("Limit 60.0 °C", "Limit 30%") → AC-7
- [ ] Limit line colour is the `muted-foreground` token → AC-7
- [ ] Night runs come from `darkShare ≥ 0.5` (a bucket at 0.33 is not shaded) → AC-8
- [ ] 1 h right edge uses the app clock, ticking every 15 s (step above) → AC-9
- [ ] Live fold bucket: a reading at `:07` lands in the `:00` point, the same one the server returns after a refetch → AC-9
- [ ] Live fold values come from the SSE `reading` event (compare one folded point with the Live tiles) → AC-9
- [ ] Duplicate check: replaying the same SSE `reading` (same `id`) does not change `n` → AC-9
- [ ] Running averages: after 5 minutes of folding, the 1 h points match the server's within the last decimal after a refetch → AC-9
- [ ] 1 h `from` after a fold is `to − 1 h` rounded up to 15 s, the same as the server → AC-9

## Commands
- [ ] `corepack pnpm --filter @solar/server exec vitest run src/charts` → 13 tests pass (window, buckets, rounding, fault selection, 422s, the `series` log line, 500 on a store failure, worst case payload under 130 KB with points under 60 KB) → AC-1, AC-2, AC-12
- [ ] `corepack pnpm --filter @solar/web exec vitest run src/charts` → fold, gaps, domains, ticks, bands, night, crosshair and remembered range tests pass → AC-4 to AC-10
- [ ] `corepack pnpm --filter @solar/web exec vitest run src/i18n/locales.test.ts` → passes once the Arabic charts strings are reviewed and listed in `ar.reviewed.json` → AC-13
- [ ] `corepack pnpm --filter @solar/web exec vitest run src/ui/source-scan.test.ts` → passes → AC-13
- [ ] With the server running against Neon (warm compute), `curl -s "localhost:8787/api/readings/series?range=7d" -o /dev/null -w "%{time_total}"` → under 1 s, and the server log shows one `series` line with `range`, `buckets`, `readings` and `ms` → AC-12

## Acceptance-criteria coverage
- AC-1: route test suite, value sourcing steps for `to`, `from`, `range`, `bucketS`, `t`, stats, wattage, rounding, `darkShare`
- AC-2: route tests, fault selection and truncation steps
- AC-3: tab and header steps, "Updated" note
- AC-4: remembered range step and unit tests
- AC-5: gap and dot, y domain, Arabic direction, tick steps and unit tests
- AC-6: band steps (tone, demo, offline, Back to charts) and unit tests
- AC-7: limit line steps
- AC-8: night step and unit test
- AC-9: live fold, drift, refetch steps and unit tests
- AC-10: crosshair touch and keyboard steps and unit tests
- AC-11: loading, empty, error steps
- AC-12: payload test, `curl` timing, phone stutter check
- AC-13: Arabic, `/ui` showcase, locale and source scan tests
