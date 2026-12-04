# 0007. 3D panel with fault highlight

**Date**: 2026-12-04
**Status**: In Progress

## Summary

The 3D panel screen shows a simple solar panel that you turn with your finger. The part tied to each open fault glows: the junction box on the back for overheat, a corner of cells for shading, every cell for low output, the cables for a cut panel, the ESP32 box for offline. The camera swings to that part, a fault card explains the cause in the same words as the push, and the five live numbers float pinned to their parts. It reuses the look already fixed in spec 0004 and the data from spec 0006, adds no server change, and loads three.js only when the panel is on screen, with a 2D drawing as the fallback.

## Requirements

**User stories**:
- As the panel owner, I want to see exactly which part of the panel failed, so that I know where to look on the real board without reading numbers.
- As the panel owner, I want the live numbers beside the parts they come from, so that I can connect a value (62 °C) to its cause (the junction box).
- As the presenter at the defense, I want each demo fault to light its own part and swing the camera to it, smoothly on a phone and on the projector, so that the committee sees the whole chain at a glance.

**Acceptance criteria**:
- **AC-1**: Each fault type lights its own part, from `faultPart` (spec 0004, AC-10), in its severity colour: overheat lights the junction box on the back (critical), shading the bottom right 2 × 2 block of the 4 × 3 cells (warning), low output all 12 cells (warning), panel cut the cables (critical), offline the controller box (critical). The glow fades on over `durations.slow1` and then stays still; when the fault clears it fades back to the calm colour over `durations.slow1`. Under reduced motion both happen at once.
- **AC-2**: The focused fault shows as a `FaultCard` under the scene whose title and cause line come from the same `faults.<type>.*` keys and values the push uses, so the card text matches the push text. "Why?" opens the `CauseSheet`.
- **AC-3**: With two or more faults open, every faulty part glows at once. Focus goes to the first fault in `sortFaults` order (critical first, then newest), and a row of fault chips lets you pick another; picking one moves the camera to its part and swaps the card.
- **AC-4**: The five live numbers (power, voltage, current, temperature, light) float as labels pinned to their parts and turn with the panel. They change within a few seconds of the board, exactly like the Live tiles. The label for a faulty metric glows in its severity colour. While the board is Offline or the phone is Reconnecting, every label goes stale (subtle text, "at 14:33:05", no glow) by the same rules as the Live tiles (spec 0006), while the part glows still follow the open faults. The header shows the same main and extra badges as the Live screen.
- **AC-5**: Dragging orbits the panel (a full turn sideways, tilt limited so the camera never goes below the horizon), pinching zooms within a set range, and there is no pan. "Rotate left", "Rotate right" and "Reset view" buttons work by touch, keyboard and screen reader. A camera move to a part takes `durations.slow2` with the `standard` easing; under reduced motion it is a jump cut. Touching the controls stops a camera move in progress.
- **AC-6**: Opening the 3D panel with faults open moves the camera to the focused part. A fault that opens while you watch takes focus and the camera moves to it, unless you touched the controls in the last 10 s; then the glow and its chip appear but the camera stays where you left it.
- **AC-7**: Open fault cards on the Live screen and on the fault page (the page a push tap opens) show "Show on 3D panel"; cleared cards show no button. On the fault page, at any width, and on the Live screen below 1024 px, it opens `/panel?fault=<id>` with that fault focused and the camera moved to it. If that fault has cleared by the time the panel has data, the panel shows the next open fault (or a calm panel) and a toast says it is back to normal. Either way the `?fault` param is then removed from the address, so a reload or Back never repeats it. On the Live screen at 1024 px and up, the button focuses the 3D scene already on that screen and moves its camera, without navigating.
- **AC-8**: At 1024 px and up, the Live screen shows the 3D panel and the readings side by side (`--layout-split`, scene first). Below 1024 px, the Live screen never downloads the 3D code.
- **AC-9**: The Live and 3D panel screens share one live stream: moving between them never opens a second stream or shows "Connecting…" again, and a newly opened fault is announced once. The fault page (opened by a push tap) opens no stream at all. Checked on a production build (dev Strict Mode mounts effects twice).
- **AC-10**: The 3D code loads as its own chunk only when a scene is shown, with a skeleton and "Connecting…" until it is ready, and it works offline after the first load. If the phone has no WebGL, the chunk fails to load, or the WebGL context is lost, the screen shows the large `PanelThumb` lit for the focused fault, the fault card, and a short message: "isn't available" when WebGL is missing or the chunk failed, "stopped" plus a "Reload 3D" button after a context loss. After a context loss the scene also comes back on its own when the browser restores the context or the app returns to the front.
- **AC-11**: On your own Android phone and on the demo iPhone, rotating stays at or above 30 fps (Chrome's FPS meter, Safari's timeline), the scene is visible within 3 s of opening `/panel` on 4G once the app has loaded before, and no frames are drawn while nothing moves (a debug frame counter stays still). The 3D chunk is at most 400 KB gzip.
- **AC-12**: In Arabic the scene is never mirrored (parts keep their physical places, the rotate buttons keep their physical meaning, only their order follows the layout), every label keeps its number and unit together in one `<bdi dir="ltr">`, and every new string exists in English and Arabic.

## Decision

**Chosen option**: Option 1: a code built React Three Fiber scene in `apps/web/src/panel3d/`, driven by one pure view model over the shared live snapshot, with one app wide stream, labels pinned through drei `Html`, a lazy chunk and a 2D fallback.

The 3D panel is a handful of simple meshes drawn in code (no model file), each part's glow and each label's state is a pure function of the `LiveSnapshot`, the link state and the focused fault id, and the scene is a lazy chunk shown on `/panel` and in the Live screen's laptop split.

**Implementation skills**: `threejs-react-three-fiber` (`cloudai-x/threejs-skills`, `.claude/skills/threejs-react-three-fiber/`) · `tanstack-query` (`tanstack-skills/tanstack-skills`, `.claude/skills/tanstack-query/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.claude/skills/vercel-react-best-practices/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.claude/skills/tailwind-4-docs/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`) · `vite` (`antfu/skills`, `.claude/skills/vite/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

**Data model sketch**: no change. Reads spec 0002's `LiveSnapshot` (`reading`, `openFaults`, `board`) and `FaultDto` through the query cache that spec 0006 fills. No table, column or migration.

**Code layout** (folder by feature):

| File | Owns |
|---|---|
| `live/live-provider.tsx` | `LiveLayout`, a parent route element for `/` and `/panel` that calls `useLive` once and renders `<Outlet />` inside a context, and `useLiveData()` (`{ query, link }` from that context). The new fault `announce` moves here. |
| `live/live-header.tsx` | The main and extra badges plus `LanguageButton`, moved out of `live-page.tsx`, used by Live and 3D panel. |
| `panel3d/panel-model.ts` | Pure: `panelView`, `partGlows`, `cellGlows`, `pickFocus`, `nextFocus`, `LABEL_ANCHORS`. No React, no three. |
| `panel3d/camera.ts` | Pure: `HOME_VIEW`, `viewFor(part)`, `rotateView(view, deltaRad)`, `cubicBezier(points)`, `lerpView(a, b, t)`. |
| `panel3d/panel-scene.tsx` | The lazy chunk: `Canvas`, lights, `ContactShadows`, `OrbitControls`, the parts, the camera rig, labels. Named export `PanelScene`, loaded with `lazy(() => import('./panel-scene').then((m) => ({ default: m.PanelScene })))`, so no default export. |
| `panel3d/parts/*.tsx` | `Cells`, `Frame`, `JunctionBox`, `Wiring`, `Controller`, `Halo`, each taking its glow as a prop. |
| `panel3d/panel-view.tsx` | `PanelView`: WebGL check, error boundary, `Suspense` skeleton, overlay for labels, the rotate and reset buttons, the fallback. Used by both screens. Props: `focusId`, `focusSeq` (a counter the owner bumps to ask for a camera move), `onTouch`. |
| `panel3d/panel-page.tsx` | `/panel`: header, `PanelView`, fault chips, focused `FaultCard`, `CauseSheet`, the `?fault` param and its toast. Owns `focusId`, `focusSeq` and `lastTouchAt`. |
| `panel3d/use-media-query.ts` | `useMediaQuery(query)`, reactive to `change` events. |
| `ui/fault-chip.tsx` | One chip per open fault (severity icon plus title), a radio group. Shown on `/ui` in both directions. |

**Scene** (scene units; starting values that task 8 tunes and then records in `design.md`, as spec 0004's follow-up asks):
- Panel: cell area 2.0 × 1.35 (the thumbnail's 68 × 46 ratio), centred at the origin, facing +z, leaning back 20° about x. Frame 0.06 wide, 0.05 deep, colour `input`, metalness 0.3.
- Cells: a backing plate in `cellLine` with 12 cell boxes (4 columns × 3 rows, 0.02 gaps, raised 0.005) in `cell`, so the gaps read as the thin raised lines. Twelve meshes, each with its own material. Column 0 is the physical left seen from the front; the shaded block is columns 2 and 3, rows 1 and 2 (bottom right, as in `PanelThumb`).
- Junction box: 0.34 × 0.22 × 0.10, `surfaceRaised`, on the **back**, centred in x, 0.4 above centre.
- Wiring: two tubes (radius 0.018, `textSubtle`) from the junction box down the back, round the bottom right corner, ending just below the frame at about (0.85, −0.95), so they are visible from the front where the thumbnail draws them.
- Controller: 0.26 × 0.14 × 0.06, `surfaceRaised`, on the front top left of the frame, with a `brand` dot.
- Halo (spec 0004): one radial gradient `CanvasTexture`, drawn once in code, on an additive plane about 1.6 times the lit part, opacity about 0.35, `depthWrite: false`, inside a drei `Billboard` so it reads from any angle. One halo per glowing part (for cells, one over the lit block).
- Camera: field of view 40°, home view position (0, 0.35, 3.4), target (0, 0, 0). `ContactShadows` at y −1.15 (below the cable ends and the power label), `frames={1}`, opacity about 0.35. Canvas `alpha: true`, `antialias: true`, `dpr={[1, 2]}`, `frameloop="demand"`.

**Glow** (pure, `panel-model.ts`):
- `partGlows(openFaults)` returns, for `junction_box`, `wiring` and `controller`, the worst severity (critical over warning) among open faults whose `faultPart` is that part, else `null`.
- `cellGlows(openFaults)` returns 12 entries: each cell takes the worst of the `cells_all` severity and, for the four shaded cells, the `cells_shaded` severity. So shading plus low output never leaves a cell unlit or double lit.
- A glowing material sets `emissive` to `glowCritical` or `glowWarning` from `tokens.ts`, `toneMapped: false`, and animates `emissiveIntensity` from 0 to about 1.6 over `durations.slow1` with the `enter` easing (`standard` back to 0 on clear), calling `invalidate()` each frame only while it animates. Reduced motion sets it at once.

**Labels** (AC-4): drei `Html` with `center`, no `occlude`, no `distanceFactor` (fixed size), rendered through `portal` into an overlay `<div dir="ltr">` laid over the canvas (`absolute inset-0 pointer-events-none`), because an `Html` mounting with its `Canvas` comes up empty otherwise (documented in `.claude/skills/threejs-react-three-fiber/SKILL.md`, line 302). `dir="ltr"` on the overlay keeps each chip's icon on the same side in Arabic, like the physical scene. Each label is a small chip with the metric icon (the same icon map `ValueTile` uses) and the value with its unit in one `<bdi dir="ltr">` via `formatValue`. Its state, value, severity and `staleAt` are the Live tile's (`liveView(snapshot, link).tiles`), so the two screens can never disagree; the stale line reuses the `ValueTile` stale key and `formatClock`, no new string. No labels render until the first reading exists (tile state `loading`). Anchors in panel space (`LABEL_ANCHORS`): temperature (0, 0.62, 0.06) over the junction box, light (−0.5, 0.1, 0.06) on the cells, voltage (0.6, −0.82, 0.06) and current (0.95, −0.82, 0.06) by the cable exit, power (0, −1.0, 0.06) under the panel.

**Controls and camera** (AC-5, AC-6):
- drei `OrbitControls` with `makeDefault`, `enablePan={false}`, `minDistance` 2.2, `maxDistance` 5.5, `minPolarAngle` 0.2π, `maxPolarAngle` 0.5π (never below the horizon), unlimited sideways. Damping on (drei default factor) normally, off under reduced motion. `onStart` calls `onTouch` (the owner records `lastTouchAt`) and cancels any camera move.
- `viewFor(part)` gives a position and target per part: `junction_box` (1.0, 0.8, −3.0) looking at (0, 0.35, 0), behind the panel; `wiring` (1.4, −0.5, 2.8) at (0.7, −0.6, 0); `cells_shaded` (0.6, 0.2, 2.9) at (0.5, −0.2, 0); `controller` (−0.6, 0.6, 2.8) at (−0.8, 0.7, 0); `cells_all` the home view.
- A camera move never travels in a straight line (from the front view to the back view that would pass through the panel). `lerpView` interpolates the target linearly and the camera in spherical coordinates around the moving target: azimuth by the shorter arc, polar angle and radius linearly, so the camera stays at least `minDistance` away the whole time. The progress is `cubicBezier(easings.standard)` over `durations.slow2`, run in `useFrame`, invalidating each frame until it ends, then the controls update. A new move (chip, button, auto focus) starts from the camera's current position, not the previous move's end. Reduced motion copies the end view at once.
- "Rotate left" and "Rotate right" move the camera 45° around the target with the same tween; "Reset view" goes to `HOME_VIEW`. Sign convention, fixed in `rotateView(view, deltaRad)` and its test: a positive delta moves the camera counterclockwise seen from above (+y). "Rotate left" passes −π/4, which turns the panel's physical left side toward you; "Rotate right" passes +π/4. Each press also calls `onTouch`. Buttons sit in a row under the canvas in a group labelled `panel.viewControls` (order follows the layout, meaning stays physical).

**Focus** (pure, `panel-model.ts`):
- `pickFocus(sorted, requestedId)` returns `requestedId` when that fault is open, else the first fault in `sortFaults` order, else `null`.
- The first snapshot a screen sees (no `prevOpenIds` yet) uses `pickFocus`, not `nextFocus`, so already open faults are not treated as new. If that gives a focus, the camera moves to it once per `PanelView` mount (AC-6); `lastTouchAt` starts at 0, so the 10 s guard never blocks this first move.
- `nextFocus({ prevOpenIds, sorted, focusId, lastTouchAt, now })` runs on every later change of `openFaults`. A fault id not in `prevOpenIds` takes focus; when several are new, the one with the latest `openedAt` wins (ties go to the first in `sorted`). `moveCamera` is true only when `now − lastTouchAt ≥ 10 000` ms. If the focused fault cleared, focus passes to the first of `sorted` with no camera move. Otherwise focus is unchanged.
- Picking a chip sets focus and always moves the camera. The chips are a `role="radiogroup"` labelled `panel.openFaults` with arrow key navigation (roving `tabIndex`); the checked chip is the focus. Each chip's accessible name is the fault title.
- The screen that shows the scene owns `focusId`, `focusSeq` and `lastTouchAt` (`PanelPage` on `/panel`, `LivePage` for the laptop split) and passes them to `PanelView`. Every explicit request (chip, "Show on 3D panel", auto focus with `moveCamera`) bumps `focusSeq`, and `PanelView` moves the camera when `focusSeq` changes.

**`/panel?fault=<id>`** (AC-7): the param is parsed with Zod as a positive integer; anything else is ignored. Once the snapshot exists, the param is consumed exactly once: if the id is open it becomes the focus (camera moves); if not, focus follows `pickFocus` and `panel.faultCleared` shows through the existing `Toast` in `AppShell` (polite, 6 s, design.md). In both cases the param is then removed with `replace` navigation, so a reload or Back never repeats it. With no param (a tab bar tap) focus follows `pickFocus`.

**"Show on 3D panel" handlers** (AC-7): `FaultCard` gets `onShow` only for an open fault. On the fault page, open means `detail.fault.clearedAt === null` (its own `FaultDetail` query, no stream), and the handler always calls `navigate('/panel?fault=' + id)`. On the Live page the handler calls the same `navigate` below `lg`; at `lg` it sets `focusId` and bumps `focusSeq` for the inline scene.

**Fallback and recovery** (AC-10):
- `canUseWebGL()` tries `webgl2` then `webgl` on a throwaway canvas, once per mount of `PanelView`, in a `useState` initialiser (no mutable module state).
- An error boundary around the lazy `PanelScene` catches a chunk load failure or a `Canvas` creation error.
- `Canvas` `onCreated` marks the scene `ready` (it then invalidates once so the first frame draws under the demand loop) and attaches listeners on `gl.domElement`: `webglcontextlost` (calls `preventDefault`) switches to the fallback with a "Reload 3D" button; the button, a `webglcontextrestored` event, or the next `visibilitychange` to visible remounts the `Canvas` with a new `key`.
- The fallback is `PanelThumb large` lit by `faultPart` of the focused fault in its severity, the page's normal card and chips, and a message: `panel.unavailable` for no WebGL or a failed chunk, `panel.lost` plus the `panel.reload` button after a context loss.

**Laptop split** (AC-8): at `lg` the Live page becomes a two column grid on `--layout-split`, `PanelView` first (inline, no chips or card of its own, since the readings column already has the cards) and the existing status line, cards and tiles second. A reactive `useMediaQuery('(min-width: 1024px)')` decides whether `PanelView` mounts at all, so below `lg` the lazy import never runs; crossing back below `lg` (a tablet rotating) unmounts it. On Live at `lg`, "Show on 3D panel" sets the inline scene's focus and moves its camera.

**Stream** (AC-9): in `main.tsx`, `<Route element={<LiveLayout />}>` wraps the `/` and `/panel` routes; `/faults/:id` stays outside it. Live and 3D panel read `useLiveData()`. The layout's `onFaultOpened` announces the title through `announce()` once. The fault page keeps only its own `FaultDetail` query and opens no stream.

**State transitions** (scene, per `PanelView`):

| From | Trigger | To |
|---|---|---|
| `checking` | WebGL available | `loading` (lazy import starts) |
| `checking` | no WebGL | `fallback` |
| `loading` | `Canvas` `onCreated` | `ready` |
| `loading` | chunk or Canvas error | `fallback` |
| `ready` | `webglcontextlost` | `lost` (fallback plus "Reload 3D") |
| `lost` | "Reload 3D" tap, `webglcontextrestored`, or app back in front | `loading` (new `Canvas` key) |

**API surface**: no new endpoint.

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/readings/latest` | GET | none | `LiveSnapshot` | none (spec 0001) | 500, retried by the query (spec 0006) |
| `/api/stream` | GET | none | SSE `reading`, `fault`, `board`, `ping` | none (spec 0001) | 503 at the client cap |
| `/api/faults/:id` | GET | `id` (path) | `FaultDetail` (fault page, unchanged) | none (spec 0001) | 404 |

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Part glow | which part | `faultPart(FaultDto.type)` (spec 0004, AC-10) |
| Part glow | colour | `FaultDto.severity` (shared fault table) → `tokens.ts` `glowCritical` / `glowWarning` |
| Part glow | which cells are "shaded" | fixed: columns 2 and 3, rows 1 and 2, matching `PanelThumb` (decided here) |
| Part glow | fade timing | `motion.ts` `durations.slow1`, `easings.enter` / `standard`; `prefersReducedMotion()` |
| Fault card | title, cause line, Why sheet | `FaultCard` content rules (spec 0004) on the focused `FaultDto`, same `faults.<type>.*` keys as the push |
| Fault chips | order, focus | `sortFaults(snapshot.openFaults)` (spec 0006) and `pickFocus` / `nextFocus` |
| Focus | requested fault | `?fault=<id>` search param (Zod, positive integer) |
| Focus | "touched in the last 10 s" | `lastTouchAt` ref set by `OrbitControls` `onStart` and the rotate buttons, compared with `Date.now()` |
| Labels | value, unit, state, severity, `staleAt` | `liveView(snapshot, link).tiles` (spec 0006) |
| Labels | position | `LABEL_ANCHORS` (decided here) |
| Header | main and extra badge | `liveView(...).main` / `.extra` (spec 0006) |
| Camera | per part view, home view | `viewFor(part)`, `HOME_VIEW` (decided here) |
| Camera | move duration and easing | `motion.ts` `durations.slow2`, `easings.standard` |
| Toast | "back to normal" | `panel.faultCleared` through the existing `Toast`, shown when the requested id is not in `openFaults` |
| Fault page button | fault is open | `FaultDetail.fault.clearedAt === null` (its own query) |
| Labels | icon, stale line | the `ValueTile` icon map and stale key with `formatClock(staleAt)` |
| Scene state | ready | `Canvas` `onCreated` |
| Laptop split | layout | `--layout-split` (spec 0004), `lg` breakpoint |
| Scene state | WebGL available, context lost | `canUseWebGL()`, the canvas `webglcontextlost` event |

**New strings** (`packages/shared/locales/{en,ar}.json`, Arabic is a draft owned by feature 14):
- `panel.sceneLabel` "3D model of the solar panel" / "نموذج ثلاثي الأبعاد للوح الشمسي"
- `panel.rotateLeft` "Rotate left" / "تدوير لليسار" · `panel.rotateRight` "Rotate right" / "تدوير لليمين" · `panel.resetView` "Reset view" / "إعادة ضبط العرض"
- `panel.openFaults` "Open faults" / "الأعطال المفتوحة" (the chip group label) · `panel.viewControls` "View controls" / "أدوات التحكم في العرض" (the button group label)
- `panel.lost` "3D view stopped" / "توقف العرض ثلاثي الأبعاد"
- `panel.faultCleared` "That fault is back to normal" / "عاد هذا العطل إلى الوضع الطبيعي"
- `panel.unavailable` "3D view isn't available on this phone" / "العرض ثلاثي الأبعاد غير متاح على هذا الهاتف" · `panel.reload` "Reload 3D" / "إعادة تحميل العرض ثلاثي الأبعاد"
- The page heading reuses `tabs.panel`.

**Key invariants**:
- A part glows if and only if an open fault maps to it through `faultPart`; its colour is the worst severity among those faults.
- A cell's glow is the worst of `cells_all` and (if shaded) `cells_shaded`; never both shown separately.
- A label is never stale and glowing at once, and always matches the Live tile for the same metric.
- Focus is always an open fault id or `null`.
- The camera never moves on its own within 10 s of a touch, except when you pick a chip or press a button.
- One `EventSource` while Live or 3D panel is showing (reopened only by spec 0006's watchdog); none on the fault page.
- A camera move never brings the camera closer than `minDistance` to its target.
- No mutable module level state in `panel3d/`; the scene reads all tokens from `tokens.ts` and `motion.ts`, with no hex or millisecond literals (the source scan test).
- The scene is never mirrored for Arabic.

**Security model**: no change. Public read of the snapshot and stream for one board, no personal data (spec 0001). The `?fault` param only selects among faults already in the snapshot.

**Configuration required**: none. New dependencies only: `three`, `@react-three/fiber` 9, `@react-three/drei` 10, and `@types/three` (dev), versions checked against React 19 at install (spec 0001 pins the lines).

**Critical test scenarios** (Vitest on the pure modules; the rest by `/check verify` on real phones):
- `partGlows` / `cellGlows`: each of the five fault types lights exactly its part in its severity; shading plus low output lights all 12 cells with the shaded four in the worse colour; overheat plus panel cut lights both. Verifies **AC-1**, **AC-3**
- `pickFocus`: a requested open id wins; a requested cleared id falls back to the first sorted fault; nothing open gives `null`. Verifies **AC-3**, **AC-7**
- `nextFocus`: a new fault 11 s after a touch takes focus with a camera move; 3 s after a touch it takes focus without one; two new faults at once focus the later `openedAt`; the focused fault clearing passes focus on without a move. Verifies **AC-6**
- `panelView` labels: board offline or link reconnecting makes every label stale with no glow while the controller still glows; an overheat makes the temperature label glow critical. Verifies **AC-4**
- `camera.ts`: `cubicBezier(easings.standard)` gives 0 at 0 and 1 at 1 and stays monotonic; `rotateView` keeps the distance to the target and a positive delta turns counterclockwise from above; `lerpView` from `HOME_VIEW` to the `junction_box` view stays at least `minDistance` from the target at every step; every `PanelPart` has a view (exhaustive). Verifies **AC-5**, **AC-6**
- Locale parity test passes with the new `panel.*` keys. Verifies **AC-12**
- Real phone: demo button through all five faults with `/panel` open, each part lights, the camera swings to the back for overheat, the card text matches the push. Verifies **AC-1**, **AC-2**, **AC-6**
- Real phone: airplane mode with the panel open, labels go stale and the badge says Reconnecting, the scene keeps rotating. Verifies **AC-4**
- Auth/permission: not applicable, the app has no login (deferred in the scope).

## Build plan

Tracer Bullet: first one fault lit on a real 3D panel from the real stream, then thicken (focus and camera, labels, fallback, the laptop split), then tune on the real phones.

1. **One stream for both live screens.** Add `LiveLayout` and `useLiveData`, nest `/` (and later `/panel`) under it with `/faults/:id` outside, move the `announce` call into it, extract `LiveHeader`, and switch `LivePage` to the context. Update `live.test.ts` only if signatures change. satisfies **AC-9**
2. **Thin thread: a lit panel on `/panel`.** Install `three`, `@react-three/fiber`, `@react-three/drei`, `@types/three`; add the `/panel` route; build `PanelView` with `Suspense` and the lazy `panel-scene.tsx`; draw the frame, 12 cells, back junction box, cables and controller with the spec 0004 lights and `ContactShadows`; write `partGlows` and `cellGlows` with the emissive fade and the halo; drive it from `useLiveData()`. Prove it with the fake board posting an overheat: the junction box glows. satisfies **AC-1**, **AC-10**
3. **Focus, card and camera.** `pickFocus`, `nextFocus`, `camera.ts` (views, tween, bezier), `OrbitControls` with the limits and `lastTouchAt`, the rotate and reset buttons, `FaultChip` and the chip row, the focused `FaultCard` with `CauseSheet`, the `?fault` param with its toast, and "Show on 3D panel" on open cards on Live and the fault page. satisfies **AC-2**, **AC-3**, **AC-5**, **AC-6**, **AC-7**
4. **Pinned labels and the header.** The overlay `div`, `Html` labels at `LABEL_ANCHORS` from `liveView(...).tiles`, glow and stale states, and `LiveHeader` on `/panel`. satisfies **AC-4**, **AC-12**
5. **Fallback and recovery.** `canUseWebGL`, the error boundary, context loss with "Reload 3D" and the remount on return to front, the `PanelThumb` fallback with its two messages. Precache: Workbox skips files over 2 MiB by default (`maximumFileSizeToCacheInBytes`), so set it to 3 MiB in the `injectManifest` options; in a production build check the 3D chunk is listed in the generated precache manifest, is at most 400 KB gzip in the build output (if larger, trim drei imports), and the panel opens in airplane mode after one visit. satisfies **AC-10**, **AC-11**
6. **Laptop split on Live.** `useMediaQuery`, the `--layout-split` grid at `lg` with the inline `PanelView`, and the button focusing it in place; confirm in DevTools that below `lg` no 3D chunk is requested. satisfies **AC-7**, **AC-8**
7. **Strings, showcase and tests.** The `panel.*` keys in both locales; `FaultChip` and the fallback in every state on `/ui` in both directions; Vitest for `panel-model.ts` and `camera.ts` per the scenarios above; the source scan stays green. satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-12**
8. **Tune and prove.** On your Android phone, the demo iPhone and the projector: tune the "about" values (emissive, halo, label anchors, camera views) and record the final numbers in `apps/web/design.md`; measure fps while rotating and time to scene on 4G; check idle with a dev only frame counter (a `useFrame` that counts into a ref shown on `/panel?debug`, stripped from production like the `/ui` showcase) that stays still when nothing moves; write the steps in `verify.md` (demo button through every fault, airplane mode, reduced motion, Arabic, no WebGL via a disabled flag). satisfies **AC-1**, **AC-11**, **AC-12**

## Consequences

**Positive**:
- The 3D panel and the Live tiles read the same model, so a number, a badge or a glow can never disagree between the two screens.
- One stream for the app removes the reconnect flash on every tab switch, which also helps the defense demo.
- Phones that never open the 3D panel (and the Live screen below 1024 px) never pay for three.js at runtime.
- The overheat moment (camera swinging to the back) gives the demo its clearest "it knows where the fault is" beat.

**Negative / tradeoffs**:
- three.js, fiber and drei add a large chunk to the precache, so the first install downloads it even if you never open the panel.
- Labels without occlusion can overlap the panel or each other at some angles; they stay readable, but task 8 has to tune the anchors on a real phone.
- The junction box on the back means the most common fault needs a camera move (or a turn) to see; the halo over the top edge is the only cue from the front if you touched the controls recently.
- The precache size limit is raised to 3 MiB, so a careless large import elsewhere would also be cached; the 400 KB gzip budget on the 3D chunk is the guard.
- Spherical camera moves are a little more code than a straight lerp, and need their own test.
- `Html` labels are DOM nodes repositioned on each frame; five is cheap, but adding many more would cost.

**Neutral**:
- No server, database or shared schema change; the server and app deploy in any order.
- The fault page gains a button; its own `FaultDetail` query is unchanged and it still opens no stream, so a push tap stays light.
- The route tree gains one layout route (`LiveLayout`) around `/` and `/panel`.
- The 2D `PanelThumb` keeps drawing the junction box on the front edge, a deliberate simplification of the 3D model.

## Follow-up

- [ ] After task 8, record the tuned scene values in `apps/web/design.md` (closes spec 0004's tuning follow-up).
- [ ] If rotation falls under 30 fps on the Android phone, add drei `PerformanceMonitor` driving `dpr` down to 1 (left out until measured).
- [ ] `apps/web/AGENTS.md` still lists React Three Fiber, drei, React Router and TanStack Query as "coming later" and points `src/App.tsx` as the root; `/sync` should refresh the stack line, the key files (`live-provider.tsx`, `panel3d/`), and add the `Html` portal gotcha.
- [ ] Feature 10 (demo button) relies on this screen labelling demo faults: the `FaultCard` demo variant already does it; check the chips show the demo state too.
