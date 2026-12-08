# 0004. Design system and UI foundation: rationale

The decision record behind [index.md](index.md). `/develop` builds from `index.md`; this file explains why.

## Context

The app has a scaffold and nothing else visual: a placeholder `index.css` with GitHub style greys. Every later slice (the overheat alert card in feature 6, live tiles in feature 7, the 3D panel in feature 8, history in feature 11) draws UI. Without one system, each slice would pick its own colours, spacing and states, and the defense would show an app that looks assembled from parts.

A design canvas now exists. Three directions were drawn on the same Live screen and direction B, "Night tiles", was picked (dark only). Its Foundation page fixes colour roles with computed contrast, Rubik type scales for English and Arabic plus a projector scale, a 4 px grid, radii, a fault only glow, breakpoints, and every component state with a motion table. It left four things open: what the components are built on, the actual values behind its motion token names, the style of the 3D scene, and how the font is loaded. It also exists only on the canvas, not in the repo, so `/develop` had no `design.md` and no tokens to read.

The forces: a solo builder with two to three weeks, so the system must be quick to stand up and easy to keep consistent. Arabic right to left is a first class requirement, not a later flip. The app is an installed PWA that must survive a bad venue network during the defense. It must run smoothly on a mid range phone, including the 3D view. And it must read well on a projector in front of a committee. Accessibility matters both for its own sake and because the canvas already commits to it (44 px targets, focus rings, severity never by colour alone).

## Options considered

The main question is how the canvas becomes code: what the components are built on. The smaller calls (motion values, 3D style, font, toast, icons, i18n timing, showcase) are listed after.

### Option 1: shadcn/ui on Radix, themed by Tailwind v4 CSS variables

Run the shadcn CLI to copy button, badge, switch, sheet and skeleton source into `apps/web/src/ui/`, built on Radix primitives (unstyled, accessible behaviour: focus trap, Esc, ARIA). Restyle them with the canvas tokens, which already use shadcn's role names (`background`, `card`, `primary`, `ring`, `muted-foreground`). Write the custom pieces (fault card, value tile, tab bar) with the same tokens.

**Pros**:
- The canvas was drawn as "shadcn/ui restyled with these tokens", so the names map one to one.
- Radix gives correct focus trapping, Esc to close, and screen reader semantics for the sheet, switch and toast, which are the parts hardest to get right by hand.
- The source is in the repo, so every detail can match the canvas; no theming API to fight.
- Works with Tailwind v4 and logical utilities, and Radix respects `dir="rtl"`.

**Cons**:
- The CLI writes defaults (radius, transitions, a shimmering skeleton) that must be retuned.
- You own the copied files; upstream fixes do not arrive by themselves.
- Adds a handful of small dependencies (`radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`).

### Option 2: Radix primitives with hand written styles, no shadcn

Install Radix and write every component's markup and classes yourself.

**Pros**:
- Same accessible behaviour as Option 1.
- No CLI, no `components.json`, no generated files to retune.

**Cons**:
- More hand work for each component, and no starting point for variants.
- The canvas's role naming would need to be wired up by hand anyway.

### Option 3: Hand built with plain React and Tailwind

No component library at all.

**Pros**:
- Smallest bundle and fewest dependencies.
- Full control.

**Cons**:
- You own focus trapping, Esc handling, focus return, and the ARIA for the sheet, switch and toast. These are exactly the bugs that show up during a live demo with a keyboard or a screen reader.
- The slowest path for a solo build on a short clock.

## Rationale

Option 1 fits the forces best. The canvas was already drawn in shadcn's vocabulary, so the token names and component shapes carry over with no translation step. That is the cheapest path from an approved design to code on a two to three week clock. Radix underneath takes the hardest accessibility work (focus trap, Esc, focus return, ARIA) off a solo builder, and that work matters for both the canvas's own commitments and a defense where someone may test with a keyboard. Option 2 has the same behaviour at more cost. Option 3 saves a few kilobytes but puts fragile interaction code on the critical path.

The cost of owning copied source is real but small here. The component count is about ten, the app has one theme, and the retuning (radius, transitions, removing the shimmer) is a one time step in the build plan. Keeping tokens as CSS variables mapped through Tailwind's `@theme inline` means a colour change is one edit (plus its mirror in `tokens.ts`, guarded by a test).

### The smaller calls

| Call | Pick | Why | Runner up |
|---|---|---|---|
| Canvas status | Final as drawn | One clear source for `/develop`; the brand blue change was already justified by contrast (white on `#4C6FFF` was 4.18:1, on `#3D5BF0` it is 5.31:1). Arabic copy stays a draft for feature 14. | Edit a few values first |
| Motion values | IBM Carbon productive: 110, 150, 240, 400, 700 ms; standard `(0.2, 0, 0.38, 0.9)`, enter `(0, 0, 0.38, 0.9)`, exit `(0.2, 0, 1, 0.9)` | The canvas's token names (`fast-02`, `moderate-01/02`, `slow-01/02`) are Carbon's, so the values are the matching ones rather than invented. Productive curves are quick and calm, which suits a monitor where motion must never distract from a fault. The canvas's reduced motion sheet fade of 150 ms already equals `moderate-01`. | Carbon expressive (softer, more playful) |
| Build scope | Every canvas component now | Later slices only place parts; one finished system shows better at the defense; fault card and sheet states were already designed. | Primitives only |
| 3D look | Stylized, matching the 2D art | Keeps the 3D panel and the fault card thumbnail the same object; matte materials and no textures load fast and render cheaply on a mid range phone. | Realistic PBR with an environment map |
| 3D glow | Emissive colour, tone mapping off, a halo plane; no post processing | Almost free per frame, so it holds frame rate with `frameloop="demand"`; still reads on a projector. Bloom needs a full screen pass every frame it renders. | Selective bloom |
| 3D background and light | Transparent canvas on the app ground; hemisphere plus one directional light; one static contact shadow | The panel sits inside the UI like a tile instead of a separate window; no shadow maps to render. | Its own gradient stage with real shadows |
| Font | Self hosted Rubik variable via Fontsource, Latin and Arabic subsets, precached | Works offline and on a bad venue network, which the defense demo needs; no request to Google. | Google Fonts link |
| Icons | `lucide-react` | shadcn's default; the canvas icons are already Lucide style; icons are imported one by one. | Hand drawn inline SVGs |
| i18n timing | Minimal i18next now | Honours the "every string through i18next" rule from the first component; feature 6 would need it anyway. Feature 14 still owns full coverage, the remembered choice and push text. | Strings as props until feature 14 |
| Proof surface | Dev only `/ui` showcase | Shows every state in both directions in one place, costs nothing in production, and `/check verify` can drive it. | Storybook or Ladle |
| `design.md` location | `apps/web/design.md` | Next to the app it governs; `/develop` finds it within three folders of the root. | Repo root |
| Panel part map | overheat to junction box, shading to covered cells, low output to all cells, panel cut to wiring, offline to the controller (ESP32) box | One pure, exhaustive function feeds both the 2D thumbnail and the 3D panel; offline points at the board, not the panel. | Low output to the output cable, offline to no part |
| Toast | Radix Toast | Pauses on hover and on keyboard focus with a set duration and a close button, exactly the canvas rule, on the base already chosen. | Sonner (pauses on hover, not on focus) |
| First language | `navigator.language`, Arabic if it starts with `ar`, else English | A sensible default with no stored state; feature 14 adds the remembered choice. | Always English |
| Token guard | `tokens.ts` mirrors `theme.css`, a Vitest test checks equality and contrast | The 3D scene needs colour values in code, and the canvas's contrast claims become a test instead of a note. | Read CSS variables at runtime with `getComputedStyle` |
| Time and duration text | Small pure helpers in `ui/format.ts`, no `Intl` | Matches spec 0002's choice for `formatValue` (no `Intl`, whose Arabic output adds direction marks that differ by runtime). | `Intl.DateTimeFormat` with `ar-u-nu-latn` |
