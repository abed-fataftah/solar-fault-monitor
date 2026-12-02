# Verify: Design system and UI foundation · spec 0004 · updated 2026-12-02

_Steps derived from spec 0004 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Start the app with `corepack pnpm dev` and open `http://localhost:5173/ui` (the showcase) unless a step says otherwise.

## UI / manual

- [ ] Open `/ui` at full width in English → every section renders (Buttons, Top bar controls, Value tiles, Tab bar, Fault cards, Panel thumbnails, Sheet and toast), text in Rubik, no console errors → AC-5, AC-9
- [ ] Press the language button (`عربي`) → `<html lang="ar" dir="rtl">`, the whole page mirrors (logo at the right, badge and `EN` at the left, tabs reversed), nothing overlaps or clips → AC-6, AC-8
- [ ] Press `Phone 390 px` in both languages → a 390 px frame shows the showcase with the floating tab bar at the bottom and no horizontal scroll → AC-3, AC-5, AC-9
- [ ] At 390 px compare each component with the canvas boards *Components* and *DirectionB* (sizes, radii, colours, icons per the *Component anatomy* and *Icons* tables) → AC-5
- [ ] In Arabic, read the voltage tile, the critical fault cause line and the offline badge → `12.38 V`, `64.2 °C` and `60.0 °C`, `34 s` read left to right with Western digits, each inside one `<bdi dir="ltr">` (devtools) → AC-6
- [ ] In Arabic, the "Show on 3D panel" arrow points left; in English it points right → AC-6
- [ ] Look at the badges and the fault cards → each state has its icon and its word (Critical, Warning, Demo, Back to normal, Offline, Night, Connecting…) → AC-7
- [ ] Look at every surface not in a fault state → no shadow or glow anywhere; only the fault tiles and the lit thumbnail parts glow → AC-3
- [ ] Tab through the showcase → every control shows the 2 px ring at offset 2; with a narrow window, tabbing to the last controls never hides the ring under the floating tab bar → AC-7
- [ ] Measure the controls in devtools → buttons, language button, tab items, sheet handle, toast close are at least 44 px tall; the switch hit area is at least 44 px → AC-7
- [ ] Press "Why?" on the critical card → the sheet opens with its title and cause; focus moves into it; Esc closes it and focus returns to "Why?"; open it again and close with the handle → focus returns again → AC-7
- [ ] Press "Show a toast" → "Alerts are on" shows, stays while hovered or focused, closes after 6 s or with its close button → AC-7
- [ ] With a screen reader on, press "Simulate a fault arriving" → the fault title is announced once, politely; the card fades in and its part glows on, then stays still; press "Clear it" → colours cross fade to calm and "Back to normal" is announced → AC-4, AC-7
- [ ] Turn on reduced motion in the OS and repeat the last three steps → the sheet only fades, the card appears at once with its glow, the clear is instant → AC-4
- [ ] Widen the window to 1024 px and up → the type scale grows (projector values) and the tabs move into the header → AC-2, AC-3
- [ ] Open `/` → the root screen shows the header (Connecting… or Online badge, language button) and the loading tiles on the theme, with "Connecting…" as a status; no placeholder colours from the scaffold → AC-12
- [ ] Build, `corepack pnpm --filter @solar/web preview`, install the app, go offline, reload → text stays in Rubik and the network tab shows no request to `fonts.googleapis.com` or `fonts.gstatic.com` → AC-2

## Value sourcing

- [ ] Fault card severity colours and word come from `FaultDto.severity`: the shading sample (warning) is amber with `TriangleAlert`, the overheat sample (critical) red with `OctagonAlert`
- [ ] Demo styling comes from `FaultDto.demo`: the panel cut sample has the dashed border and "Demo · Critical"
- [ ] Cleared variant comes from `clearedAt`: the cleared overheat card is calm, titled "Overheating cleared", meta time 14:35, line "Lasted 3 min", no cause, no glow
- [ ] Cause line order: demo card shows "Started from the demo button"; the low output card (limit null) shows only `1.20 W`; the overheat card shows `64.2 °C, limit 60.0 °C`
- [ ] Meta time uses `formatClock(openedAt)` in device local time: change the OS time zone and reload → the samples still read 14:32, 15:10, 16:02 (they are built from local dates)
- [ ] Thumbnail part comes from `faultPart(type)`: overheat lights the junction box, shading the covered cells, low output all cells, panel cut the wiring, offline the controller
- [ ] Value tile number and unit come from `formatNumber` and the `unit` prop: `0.815 A` keeps three decimals, `80 %` none
- [ ] Stale tile time comes from `formatClock(staleAt, true)`: "at 14:33:05"
- [ ] Offline badge seconds come from `offlineSeconds`: "Offline · 34 s"
- [ ] First language comes from `navigator.language`: set the browser language to Arabic, clear site data, open `/` → it starts in Arabic RTL; set it to English → English LTR
- [ ] Toast duration is the fixed 6000 ms

## Commands

- [ ] `corepack pnpm --filter @solar/web test` → token drift, contrast, locale parity, source scan, `faultPart`, time helpers and motion tests pass → AC-1, AC-4, AC-6, AC-8, AC-10
- [ ] Change one hex in `apps/web/src/ui/theme.css` only, run the tests → the drift test fails; restore → AC-1
- [ ] Darken `--text-subtle` and `textSubtle` together, run the tests → the contrast test fails; restore → AC-1
- [ ] Add `ml-2` and `[transition:all_300ms]` to a component class, run the tests → the source scan fails on both; restore → AC-4, AC-6
- [ ] Add a fake type to `FAULT_TYPES` in shared, run `corepack pnpm typecheck` → `faultPart` fails to compile; restore → AC-10
- [ ] `corepack pnpm --filter @solar/web build`, then search `apps/web/dist` for `SOLAR_UI_SHOWCASE` → nothing found → AC-9
- [ ] In `apps/web/dist`: only `rubik-latin-…woff2` and `rubik-arabic-…woff2` exist, both listed in `sw.js`; `manifest.webmanifest` has `theme_color` and `background_color` `#0B1026`; `index.html` has `<meta name="theme-color" content="#0B1026">` → AC-2, AC-12
- [ ] Open `apps/web/design.md` → it holds character, mandate, composition and component rules, the motion plan, the 3D scene style and pointers to `theme.css`, `tokens.ts`, `motion.ts`, with no hex or millisecond value → AC-11

## Acceptance criteria coverage

- AC-1: drift and contrast tests, two mutation commands
- AC-2: font, offline and projector steps, dist font check
- AC-3: phone frame, no shadow, 1024 px steps
- AC-4: arrival, reduced motion, source scan mutation
- AC-5: full width, phone frame and canvas comparison steps
- AC-6: language flip, bidi, arrow, source scan
- AC-7: icons and words, focus ring, tap targets, sheet, toast, live region
- AC-8: language flip, first language, locale parity test
- AC-9: showcase steps, dist marker search
- AC-10: thumbnail parts, `faultPart` tests and compile check
- AC-11: `design.md` step
- AC-12: root screen and dist manifest checks

_Already run during `/develop` on 2026-12-02: all commands above passed (each mutation failed the right test), the dist checks held, and the showcase was rendered in both languages at full width and in the 390 px frame (sheet focus return, toast, live region and tap targets checked in the browser). Not yet run: screen reader, reduced motion, offline install, and the canvas side by side comparison._
