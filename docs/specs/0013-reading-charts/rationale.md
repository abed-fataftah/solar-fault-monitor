# 0013. Reading charts: rationale

## Context

> ⚠️ Premise note: this is stretch work. The scope says to build charts only after the evaluation phase (rows 15 and 16) is done, inside a 2 to 3 week window before the report and defense. The design is worth fixing now, so the build is quick when time allows, but starting it before the evaluation numbers and the demo run are solid trades evidence the committee will grade for a feature they won't. The build plan is sliced so step 1 alone (one live temperature chart) is a usable, demonstrable result if time runs out.

The app shows the panel's state right now (Live), where a fault is (Panel), and which faults happened (History). Nothing shows how the values moved over time: how hot the panel got before an overheat fired, how wattage fell while light stayed high (a panel cut), or that light dropped at dusk and nothing fired because it was night. For the defense, that is the missing picture between "a fault fired" and "here is why it was correct".

The data is already there. The ESP32 posts one reading every 5 seconds (spec 0002), which is about 720 rows an hour, 17,280 a day and around 518k over the 30 day retention, each with voltage, current, temperature, light, dust and the dark and demo flags. Wattage is not stored; it is voltage times current. Faults are stored one row per occurrence with open and clear times, and the board's current limits sit in `board_state.limits`, which the live snapshot already serves. Spec 0002 deliberately left the charts route to this feature.

The forces: a phone at 390 px has about 350 px of plot width, so anything over a few hundred points per chart is wasted bytes and draw time; the app is a PWA on mobile data whose server (Render free) and database (Neon free) may be asleep; the app has a strict design system (Night tiles, dark only, token colours, logical layout for Arabic, 44 px tap targets, no horizontal motion) and a rule against module level mutable state; and the whole thing is built solo under a hard deadline, so every moving part must earn its place. The four ranges picked are 1 h, 6 h, 24 h and 7 d, well inside retention.

Not deciding leaves the route shape, the bucketing rule and the drawing approach to be guessed during the build, and those three choices fix the payload size, the live update logic and how faults can be tapped.

## Options considered

### Option 1: Bucketed series on read with `date_bin`, own SVG on `d3-scale` and `d3-shape`

The server groups readings into fixed time buckets in one Postgres query per request and returns average, min and max per bucket plus the faults in the window. The app draws each chart as React rendered SVG: `d3-scale` maps values and times to pixels, `d3-shape` builds the line and area paths, and everything else (bands, limit line, crosshair, axes) is plain JSX on the theme tokens.

**Pros**:
- Small (two focused libraries, about 15 KB) and boring: d3's scales and shapes are the long settled base under most chart libraries.
- Fault bands are real `<a>` elements: tappable, focusable, with the app's focus ring and accessible names, which the design system requires.
- Full control of colours, RTL handling (plot stays left to right inside a mirrored page) and the no motion rule.
- No new table, job or index; the query rides the existing `received_at` index.

**Cons**:
- You write and own the axis, tick, gap and crosshair code, which a chart library would give you.
- SVG slows down past a few thousand points per chart; fine at 240, but it caps how far you could push raw detail.
- The 7 d query aggregates about 120k rows on every request.

### Option 2: Bucketed series on read, drawn with uPlot

Same server, but the app draws with uPlot, a very fast canvas chart library.

**Pros**:
- The fastest renderer available, comfortable with tens of thousands of points.
- Axes, ticks, cursor sync across charts and series come built in.

**Cons**:
- Imperative, not React: wrapping it means effects, refs and manual cleanup, against the project's functional style.
- Canvas has no elements, so tappable, focusable, labelled fault bands need custom plugins plus a parallel set of hidden links for accessibility.
- Theming happens in its own option objects, outside the Tailwind token system the source scan guards.

### Option 3: Bucketed series on read, drawn with Recharts

Same server, the app uses Recharts' React chart components.

**Pros**:
- The quickest to a first chart; declarative React components with tooltips and reference areas.
- `ReferenceArea` and `ReferenceLine` map directly to fault bands and limit lines.

**Cons**:
- The heaviest option (it pulls in a large part of d3 plus its own layer), on a PWA already carrying three.js.
- Its RTL and styling behaviour fights the logical utility rule and the token colours; tooltips and legends need overriding to pass the source scan and the 44 px target rule.
- Reference areas are not links; tapping a band to open the fault needs click handlers on SVG groups without proper focus and naming.

### Option 4: Rollup table filled by a timer, any renderer

A new `reading_buckets` table holds per minute (and per hour) aggregates written by a timer as readings arrive, and the route reads those rows instead of raw readings.

**Pros**:
- The 7 d read becomes 168 indexed rows, constant cost no matter how long the board runs.
- Longer ranges (30 d, more) get cheap.

**Cons**:
- A migration, a job, a backfill, and a second copy of the data that can drift from `readings` (late or duplicate readings, the daily prune).
- A second module of mutable timer state, which the project rules keep to the SSE set and the offline timer.
- Solves a speed problem nobody has measured, for one board and a 7 d maximum.

## Rationale

The deciding force is the design system plus the demo, not raw speed. At 240 points per chart, all three renderers are fast enough; what differs is whether a fault band can be a real, focusable link with the app's look in both directions. Option 1 gets that for free because the band is just an `<a>` in the SVG, and the line and area paths are the only part where a library actually helps, which is exactly what `d3-shape` and `d3-scale` provide and nothing more. uPlot (Option 2) is the stronger pick when you need tens of thousands of points, but that need was removed by bucketing on the server, so its speed buys nothing here while its canvas and imperative API cost accessibility work and break the functional style. Recharts (Option 3) is the fastest to a first picture, but it is the heaviest bundle and the hardest to bend to the token and logical layout rules the source scan enforces.

Bucketing on read with `date_bin` (Options 1 to 3) beats a rollup table (Option 4) on the simplicity force: one query over an existing index, no migration, no job, no drift, no new mutable module. The cost, about 120k rows aggregated per 7 d request, is small for Postgres on one board, and AC-12 makes it measured (a logged `ms` per request and a 1 second budget) instead of assumed. If that budget is ever missed, a rollup table is the clear next step and the route's response shape does not change. Sending raw rows to the phone was rejected outright: about 120k rows for 7 d over mobile data fails "loads without lag" before drawing starts.

Aligning buckets to the Unix epoch is what keeps the live 1 h view honest: the app folds each SSE reading into the same bucket the server would have put it in, using one `floor`, so the live line and the next refetch agree. Averages alone would hide a 2 second overheat spike inside a 15 second bucket, which is why each bucket carries min and max and the chart draws them as a faint band; the spike stays visible even at 7 d, at the cost of knowing its time only to the bucket.
