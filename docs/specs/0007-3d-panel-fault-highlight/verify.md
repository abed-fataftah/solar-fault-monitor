# Verify: 3D panel with fault highlight · spec 0007 · updated 2026-12-04
_Steps derived from spec 0007 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Already seen by `/develop` against a mock API on a laptop browser (not a substitute for the phone steps): overheat lights the junction box and the camera swings behind; a panel cut arriving takes focus, swings the camera to the cables and shows the chips; picking a chip moves the camera; Live to 3D panel keeps "Online" with no "Connecting…"; "Show on 3D panel" at laptop width focuses the inline scene; `?fault=99` shows the toast and drops the param; a forced context loss shows the fallback and the scene returns on restore; the idle frame counter stays still; Arabic mirrors the layout but not the scene.

## UI / manual (real phones and the projector)
- [ ] Open `/panel` with the board running, press the demo button through every fault → overheat lights the junction box (critical red, back), shading the bottom right 2 × 2 cells (warning amber), low output all 12 cells (amber), panel cut the cables (red), offline the ESP32 box (red); each glow fades on and then stays still, and fades back to calm on clear → AC-1
- [ ] For each fault, compare the card under the scene with the push on the phone → same title and cause line; "Why?" opens the cause sheet → AC-2
- [ ] Open shading plus low output together → all 12 cells lit, the shaded four never unlit; chips appear, critical first then newest, and picking a chip swings the camera and swaps the card; arrow keys move between chips → AC-1, AC-3
- [ ] Watch the five labels while the board runs → each sits on its part, turns with the panel, matches the Live tile within a few seconds; the label of the faulty metric glows → AC-4
- [ ] Airplane mode with `/panel` open → badge says Reconnecting, every label goes stale ("at 14:33:05", no glow), the part glows stay, the scene still rotates → AC-4
- [ ] Unplug the board for the offline window → badge says Offline, labels stale, the ESP32 box glows → AC-4
- [ ] Drag, pinch, then try to drag below the panel → full turn sideways, zoom stops at the limits, never below the horizon, no pan; Rotate left turns the panel's physical left toward you, Rotate right the other way, Reset view goes home; all three by touch, keyboard (Tab, Enter) and VoiceOver or TalkBack → AC-5
- [ ] Start a camera move (pick a chip) and touch the scene mid move → the move stops where you touched → AC-5
- [ ] Turn on reduced motion in the phone settings, repeat a chip pick and a fault → camera jump cuts, glow appears at once → AC-1, AC-5
- [ ] Open `/panel` with a fault open → the camera moves to its part; drag the panel, then within 10 seconds trigger a new fault → its glow and chip appear, the camera stays; wait more than 10 seconds and trigger another → the camera moves to it → AC-6
- [ ] On a phone, tap "Show on 3D panel" on a Live card and on the fault page from a push → `/panel` opens with that fault focused, then the address shows plain `/panel`; Back does not reopen it → AC-7
- [ ] Open a push for a fault that already cleared, then open `/panel?fault=<that id>` → the next open fault (or a calm panel) and the toast "That fault is back to normal" → AC-7
- [ ] Cleared fault cards (Live after clear, fault page) → no "Show on 3D panel" button → AC-7
- [ ] On a laptop at 1024 px and up → Live shows the scene first and the readings beside it; "Show on 3D panel" moves that scene's camera without leaving Live → AC-7, AC-8
- [ ] Below 1024 px, DevTools Network tab, open Live and stay there → no `panel-scene-*.js` request; rotate a tablet across 1024 px → the scene mounts and unmounts → AC-8
- [ ] On a production build (`pnpm --filter @solar/web build && pnpm --filter @solar/web preview`), switch Live ↔ 3D panel several times with DevTools Network open → one `/api/stream` request only, never "Connecting…" again, a new fault announced once; open a push's fault page → no stream request → AC-9
- [ ] First open of `/panel` → skeleton and "Connecting…" until the scene shows; after one visit, airplane mode and reload `/panel` → the scene still opens → AC-10
- [ ] Chrome with hardware acceleration off (no WebGL) → large thumbnail lit for the focused fault, the card, and "3D view isn't available on this phone" → AC-10
- [ ] In DevTools console on `/panel`: `document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()` → "3D view stopped" and "Reload 3D"; tap it → the scene returns; also returns on `restoreContext()` or after switching apps and back → AC-10
- [ ] Your Android phone with Chrome's FPS meter, the demo iPhone with Safari's timeline, rotating continuously → at or above 30 fps → AC-11
- [ ] On 4G after one earlier visit, time from tapping the 3D panel tab to the scene showing → under 3 s → AC-11
- [ ] Open `/panel?debug` in `pnpm dev`, stop touching → the frame counter stays still (it only moves while something moves) → AC-11
- [ ] Switch to Arabic on `/panel` → the scene is not mirrored (junction box, cables and controller keep their places), Rotate left still turns the physical left toward you, button order flips, every label reads `62.4 °C` left to right → AC-12
- [ ] On the projector at the venue → glows, halo and labels read clearly from the back of the room; record tuned values in `apps/web/design.md` → AC-1, AC-11

## Commands
- [ ] `corepack pnpm --filter @solar/web test` → panel model, camera, locale parity and source scan pass → AC-1, AC-3 to AC-6, AC-12
- [ ] `corepack pnpm check` → lint, format, typecheck clean
- [ ] `corepack pnpm --filter @solar/web build` → `panel-scene-*.js` at most 400 KB gzip (was 254.5 KB), listed in `dist/sw.js`, and no `WebGLRenderer` in `assets/index-*.js` → AC-10, AC-11

## Value sourcing
- [ ] Part glow (`faultPart`, severity → `glowCritical` / `glowWarning`): run each fault type → the part and colour match the 2D thumbnail on its card
- [ ] Shaded cells (columns 2 and 3, rows 1 and 2): shading alone → exactly the bottom right block, same corner as the thumbnail
- [ ] Fade timing (`durations.slow1`, reduced motion): watch a glow on and off with and without reduced motion
- [ ] Card text (`faults.<type>.*`): card text equals push text for every type, in both languages
- [ ] Chip order and focus (`sortFaults`, `pickFocus` / `nextFocus`): two faults of different severity → critical chip first and focused
- [ ] Requested fault (`?fault`, Zod positive integer): `/panel?fault=abc` and `/panel?fault=-1` → ignored, no toast, param removed
- [ ] Touch guard (`lastTouchAt`, 10 000 ms): the AC-6 step above, at 3 s and 11 s after a touch
- [ ] Labels (`liveView(...).tiles`): the same number, state and stale time as the Live tile for every metric, online, offline and reconnecting
- [ ] Label positions (`LABEL_ANCHORS`): each label beside its part from the front and the side
- [ ] Header (`liveView(...).main` / `.extra`): the same badges on Live and 3D panel, including Night and Demo
- [ ] Camera views (`viewFor`, `HOME_VIEW`) and move timing (`durations.slow2`, `standard`): each part's view frames that part
- [ ] Toast (`panel.faultCleared`): the cleared `?fault` step above
- [ ] Fault page button (`clearedAt === null`): open and cleared fault pages
- [ ] Scene state (`onCreated`, `canUseWebGL`, `webglcontextlost`): the AC-10 steps above
- [ ] Laptop split (`--layout-split`, `lg`): the AC-8 steps above

## Acceptance-criteria coverage
- AC-1: demo button run, shading plus low output, reduced motion, projector, unit tests
- AC-2: card vs push · AC-3: two faults and chips
- AC-4: labels live, airplane mode, offline board
- AC-5: drag, pinch, buttons, stop mid move, reduced motion
- AC-6: open with a fault, 10 second touch guard
- AC-7: Show on 3D panel from Live and the fault page, cleared `?fault`, cleared cards, laptop in place
- AC-8: laptop split, no chunk below 1024 px
- AC-9: production build, one stream
- AC-10: skeleton, offline reopen, no WebGL, context loss, build output
- AC-11: fps, time to scene, idle frame counter, chunk budget
- AC-12: Arabic, locale parity test
