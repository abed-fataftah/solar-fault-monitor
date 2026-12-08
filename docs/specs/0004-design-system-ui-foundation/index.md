# 0004. Design system and UI foundation

**Date**: 2026-12-02
**Status**: In Progress

## Summary

This spec turns the approved design canvas (direction B, "Night tiles", dark only) into the app's real design system. Colours, type, spacing, radii, glow and motion become CSS variables in one Tailwind v4 theme file. Every component the canvas draws gets built once, on shadcn/ui over Radix (ready made accessible building blocks whose source is copied into the repo), and each one works in Arabic right to left and in English. It also settles the three things the canvas left open: motion timings (IBM Carbon's "productive" values), the 3D scene style (a stylized panel that matches the 2D art, glowing through its own material colour, no post effects), and the Rubik font, which is bundled with the app so it works offline. Later slices (live readings, the overheat alert, the 3D panel) then only place finished components instead of inventing a look.

## Requirements

**User stories**:
- As the panel owner, I want every screen to share one calm, dark look where a fault is the only thing that glows, so that I see at once what needs attention.
- As an Arabic reader, I want every component to lay out right to left with readable Arabic type, while numbers and units stay as they are, so that the app feels native and not mirrored by accident.
- As the person defending the project, I want the type to grow on a projector and the app to render its own font without the network, so that the demo reads well and survives a bad venue network.
- As the developer building later slices, I want finished components with all their states and a single page that shows them, so that features 6, 7, 8 and 11 never reinvent a button, card or badge.

**Acceptance criteria**:
- **AC-1**: `apps/web/src/ui/theme.css` defines every colour role from the canvas (the *Colour roles* table below) as CSS variables with the exact hex values, and maps them into Tailwind v4 with `@theme inline`, so utilities such as `bg-card`, `text-muted-foreground`, `bg-critical`, `ring-ring` exist. `apps/web/src/ui/tokens.ts` holds the same values for code that cannot read CSS (the 3D scene, tests). A Vitest test fails if any hex in `theme.css` differs from `tokens.ts`, and fails if any text pair in the *Contrast pairs* table is below 4.5:1 (3:1 for the `input` boundary).
- **AC-2**: Rubik (variable weight axis; the app uses 400, 500 and 600) is bundled with `@fontsource-variable/rubik`, importing only the Latin and Arabic per subset CSS files (exact file names from the installed package, never the all subsets `wght.css`), and its woff2 files are precached by the service worker. With the installed app offline, text renders in Rubik, and the network tab shows no request to `fonts.googleapis.com` or `fonts.gstatic.com`. Arabic uses the taller line heights, letter spacing 0, no uppercase and no italic. Values use tabular digits. At 1024 px wide and up, the projector type scale applies.
- **AC-3**: Spacing follows the 4 px grid, radii are 10 (chip), 20 (tile), 24 (card), 28 (sheet top, floating nav) and pill (buttons, badges). Breakpoints are phone 360 to 767 (2 tile columns, max width 480), tablet 768 to 1023 (3 columns, max 720), laptop 1024 and up (max 1440, tabs move to the top bar). The only shadows anywhere are `glow-critical` and `glow-warning`, and they appear only on a fault.
- **AC-4**: Motion tokens exist as CSS variables with these values: `--dur-fast-2` 110ms, `--dur-mod-1` 150ms, `--dur-mod-2` 240ms, `--dur-slow-1` 400ms, `--dur-slow-2` 700ms, `--ease-standard` `cubic-bezier(0.2, 0, 0.38, 0.9)`, `--ease-enter` `cubic-bezier(0, 0, 0.38, 0.9)`, `--ease-exit` `cubic-bezier(0.2, 0, 1, 0.9)`. `apps/web/src/ui/motion.ts` exports the same numbers for code. Every transition and keyframe animation in `apps/web/src` uses only these variables (no raw millisecond or `cubic-bezier` value outside `theme.css` and `motion.ts`, checked by the source scan test), and no `infinite` iteration count exists anywhere. A `@media (prefers-reduced-motion: reduce)` block in `theme.css` applies the table's reduced motion column. Whether each moment looks right is a manual check against the *Motion plan* table.
- **AC-5**: These components exist in `apps/web/src/ui/` with every state the canvas draws: `Button` (primary and secondary; default, hover, pressed, focus, disabled), `StatusBadge` (online, connecting, offline with seconds, night, demo), `LanguageButton`, `Switch` (off, on, focus), `ValueTile` (normal, fault, stale, loading; hero variant for power), `Skeleton`, `TabBar` (active, idle, focus), `FaultCard` (critical, warning, cleared, demo), `PanelThumb`, `CauseSheet`, `Toast`, and `AppShell`. At phone width (390 px) each matches the *Component anatomy* table and the *Icons* map (a manual visual check on the showcase).
- **AC-6**: With `<html lang="ar" dir="rtl">`, every component mirrors its layout: start and end swap, the "Show on 3D panel" arrow points the other way, and nothing overlaps or clips. Every number with its unit, and every time, sits in one `<bdi dir="ltr">` (value and unit together, never as separate flex children), so it reads `12.38 V` in both directions with Western digits; inside a translated sentence this is done with `<Trans>` components, not string concatenation. A Vitest source scan over `apps/web/src` fails on physical layout classes (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, `text-right`, `rounded-l`, `rounded-r`, `border-l`, `border-r`) and on `shadow-` classes other than the two glow utilities; generated shadcn code is fixed to pass it. No UI motion is horizontal, so nothing needs to flip.
- **AC-7**: Accessibility: every control is a real `<button>`, `<a href>` or labelled input; every interactive element shows the 2 px `ring` colour focus ring at offset 2 on `:focus-visible`, never hidden under the floating tab bar (content has 96 px bottom padding on phone); every tap target is at least 44 px. Severity is never colour alone (each state has its icon and a word: Critical, Warning, Demo, Back to normal). Decorative icons carry `aria-hidden`. `CauseSheet` has a visible Radix `Dialog.Title` and `Dialog.Description`, traps focus, closes on Esc and on its labelled handle button, and returns focus to what opened it. `Toast` (Radix, `type="background"` so it announces politely, `swipeDirection="down"`) shows for 6 s, pauses while hovered or focused, and has a close button; its `Toast.Provider` and `Toast.Viewport` are mounted once in `AppShell`. `AppShell` holds one persistent, visually hidden `aria-live="polite"` region that exists from first render; a newly arrived fault writes its title there (via `announce(text)`), and the loading text uses `role="status"`.
- **AC-8**: i18next and react-i18next are set up in `apps/web/src/i18n/`. Strings live in `packages/shared/locales/en.json` and `ar.json` (exported from `@solar/shared` as `./locales/*`), holding exactly the keys in *Locale keys*, both files with the same key set; `ar.json` carries a top level `"_draft": true` (ignored by the loader) until feature 14 reviews it. i18next initialises synchronously with both files bundled (`useSuspense: false`) and sets `lang` and `dir` on `<html>` before the first render. No component holds a hardcoded user visible string (the showcase's own labels are exempt, see AC-9). `LanguageButton` switches the language and sets `lang` and `dir` in the same step. The first language is Arabic when `navigator.language` starts with `ar`, else English; remembering the choice is feature 14's.
- **AC-9**: In `pnpm dev`, the path `/ui` shows a showcase with every component in every state (built from the sample faults and readings in *Showcase data*), a language toggle that flips the whole page between English LTR and Arabic RTL, and a width toggle (390 px phone frame, full width). The showcase's own headings and labels live in `ui/showcase/strings.ts` (bilingual, not in the locale files) and include the marker `SOLAR_UI_SHOWCASE`. The showcase is absent from the production build: searching `apps/web/dist` for `SOLAR_UI_SHOWCASE` finds nothing.
- **AC-10**: `faultPart(type)` in `apps/web/src/ui/fault-part.ts` maps each fault type to one panel part, exhaustively (a `never` check): overheat to `junction_box`, shading to `cells_shaded`, low output to `cells_all`, panel cut to `wiring`, offline to `controller`. The fault card thumbnail lights exactly that part, and feature 8's 3D panel reuses the same function.
- **AC-11**: `apps/web/design.md` exists and holds the art direction: character, build mandate, composition and component rules, the motion plan, the 3D scene style (the *3D scene style* section below), and pointers to `theme.css`, `tokens.ts` and `motion.ts` for the values (no hex or millisecond value copied into it).
- **AC-12**: The PWA manifest's `theme_color` and `background_color` are `#0B1026`, `index.html` has `<meta name="theme-color" content="#0B1026">`, the precache pattern includes `woff2`, and the scaffold's placeholder `index.css` colours are gone (the root screen uses the theme).

## Decision

**Chosen option**: Option 1: shadcn/ui on Radix, themed by Tailwind v4 CSS variables, with Carbon productive motion, a stylized emissive 3D scene and a bundled Rubik font

Build the canvas as a token driven system: one `theme.css` of CSS variables (mirrored in `tokens.ts` and guarded by a test), shadcn/ui components on Radix restyled to those tokens plus a few custom compositions, all strings through i18next, proven on a dev only `/ui` showcase in both directions.

**Implementation skills**: `shadcn` (`shadcn-ui/ui`, `.claude/skills/shadcn/`) · `lucide-icons` (`aksuharun/skills`, `.claude/skills/lucide-icons/`) · `react-i18next` (`yildizberkay/skills`, `.claude/skills/react-i18next/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.claude/skills/tailwind-4-docs/`) · `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`) · `threejs-react-three-fiber` (`cloudai-x/threejs-skills`, `.claude/skills/threejs-react-three-fiber/`) · `vite` (`antfu/skills`, `.claude/skills/vite/`) · `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.claude/skills/vercel-react-best-practices/`)

**Design source**: the design canvas https://claude.ai/artifact/Pfau3QHHUiiUDPdejXbTxi, pages *Foundation* (boards `Foundation.dc.html`, `Components.dc.html`) and *Directions* (board `DirectionB.dc.html`, the picked direction, for composition). The canvas values are final as drawn (approved 2026-12-02), including the brand blue change from `#4C6FFF` to `#3D5BF0`. The canvas Arabic copy is a draft owned by feature 14.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Colour roles (`theme.css` and `tokens.ts`)

| Token | Hex | Paired text | Use |
|---|---|---|---|
| `background` | `#0B1026` | `foreground` | App ground |
| `card` | `#151C3B` | `foreground` | Tiles, cards, tab bar |
| `surface-raised` | `#1C2550` | `foreground` | Nav, toggles, sheet, secondary button |
| `border` | `#232B55` | none | Hairlines only, decorative |
| `input` | `#5A66A8` | none | Control boundaries (switch track off) |
| `foreground` | `#EEF0FF` | | Main text |
| `muted-foreground` | `#A7AED6` | | Labels, units |
| `text-subtle` | `#8C93C2` | | Hints, idle tabs, stale values, disabled label |
| `primary` | `#EEF0FF` | `primary-foreground` `#0B1026` | Main pill button |
| `brand` | `#3D5BF0` | `brand-foreground` `#FFFFFF` | Active tab, logo, switch on |
| `ring` | `#8FA6FF` | | Focus ring, 2 px |
| `ok` | `#13203A` | `ok-foreground` `#9FE8C6` | Online, back to normal |
| `warning` | `#2A2213` | `warning-foreground` `#FFC46B` | Low output, shading |
| `critical` | `#2A1530` | `critical-foreground` `#FFA3A3` | Overheat, panel cut, offline |
| `glow-critical` | `#FF6B6B` | | Rings, part glow |
| `glow-warning` | `#FFB547` | | Rings, part glow |
| `demo` | `#221A48` | `demo-foreground` `#CDBEFF` | Demo label, dashed border |
| `cell` | `#24357F` | | Panel art, 2D and 3D, decorative |

Component level values (also in both files; CSS variable name, then hex): `--primary-hover` `#FFFFFF`, `--primary-pressed` `#D9DCF5`, `--secondary-hover` `#26306A`, `--cause-text` `#D9DCF5`, `--critical-value` `#FFB1B1`, `--online-dot` `#7CE3B5`, `--cell-line` `#3D55B8`, `--border-critical` `#57284F`, `--border-warning` `#5A4417`, `--border-ok` `#1F3A4A`, `--demo-dashed` `#6B5BC4`. In `tokens.ts` the keys are the camel case of the variable name (`--primary-hover` is `primaryHover`); the drift test maps between them.

State colours not drawn as their own swatch: disabled button = `surface-raised` background with `text-subtle` text (no opacity); warning value text = `warning-foreground`; stale value and label = `text-subtle`; sheet overlay = `--overlay: rgba(11, 16, 38, 0.7)` (not a hex, so outside the drift test).

shadcn role aliases (so generated components resolve): `secondary`, `popover` and `accent` = `surface-raised` (their foregrounds = `foreground`); `muted` = `card` (foreground `muted-foreground`); `destructive` = `critical` (foreground `critical-foreground`). Tailwind's default shadows are turned off (`--shadow-*: initial` in `@theme`), and the only shadow utilities are `shadow-glow-critical` and `shadow-glow-warning`.

Only colours go through `@theme inline` (they are fixed values). Type, layout and motion variables are plain CSS variables in `:root` so the `:lang(ar)` and 1024 px overrides take effect.

Glow shadows: `glow-critical` = `0 0 0 1px #FF6B6B, 0 0 18px rgba(255,107,107,.35)`, `glow-warning` = `0 0 0 1px #FFB547, 0 0 18px rgba(255,181,71,.3)`; thumbnail part glow `0 0 12px 3px` at `.65` (critical) and `.55` (warning).

**Contrast pairs** (the test computes these with the WCAG relative luminance formula): `foreground` on `background`, `card` and `surface-raised`; `muted-foreground` on `background` and `card`; `text-subtle` on `background`, `card` and `surface-raised`; `primary-foreground` on `primary`; `brand-foreground` on `brand`; each state foreground on its state background (`ok`, `warning`, `critical`, `demo`); `ring` on `background` and `surface-raised`; cause text and critical value text on `critical`; all at 4.5:1 or more. `input` on `background` at 3:1 or more (a non text boundary).

### Type (Rubik variable, `@fontsource-variable/rubik`)

| Role | English size/line · weight | Arabic size/line | Projector English (1024 px and up) | Projector Arabic |
|---|---|---|---|---|
| Display (hero value) | 36/44 · 500 | 36/52 | 64/72 | 64/80 |
| Title (status line) | 22/30 · 500 | 22/34 | 32/40 | 32/44 |
| Value (tiles) | 26/32 · 500 | 26/36 | 40/48 | 40/52 |
| Card (fault title) | 17/22 · 600 | 17/26 | 22/30 | 22/34 |
| Body | 15/22 · 400 | 15/26 | 18/28 | 18/32 |
| Small (meta) | 13/18 · 400 | 13/21 | 13/18 | 13/21 |
| Micro (tab labels) | 12/16 · 500 | 12/18 | 12/16 | 12/18 |

Each role is a pair of CSS variables (`--text-display-size`, `--text-display-line`, and so on) set in `:root`, overridden under `:lang(ar)` and inside `@media (min-width: 1024px)`, and used through small utility classes (`text-display`, `text-title`, `text-value`, `text-card`, `text-body`, `text-small`, `text-micro`).

Arabic line heights apply through `:lang(ar)`. Emphasis is weight 600 in both scripts. Values use `font-variant-numeric: tabular-nums`. Units stay `V`, `A`, `W`, `°C`, `%` in both languages. System font stack (`system-ui, sans-serif`) is the fallback while Rubik loads (`font-display: swap`).

### Space, radii, layout

4 px grid (4, 8, 12, 16, 20, 24, 32, 40, 48), which Tailwind's default spacing scale already gives. Phone side padding 16, tile gap 12, tap targets at least 44. Radii as in AC-3 (`--radius-chip` 10px, `--radius-tile` 20px, `--radius-card` 24px, `--radius-sheet` 28px, pills use `rounded-full`).

Layout variables: `--layout-max-phone` 480px, `--layout-max-tablet` 720px, `--layout-max-laptop` 1440px, `--layout-split` `3fr 2fr`, `--tabbar-clearance` 96px. Breakpoints use Tailwind's defaults `md` (768 px) and `lg` (1024 px), which match the canvas. `AppShell` owns the page width (max width per breakpoint, centred), the side padding, the bottom clearance below `lg` so focus never hides under the floating tab bar, the live region and the toast viewport. The laptop split view itself (3D panel 3fr, readings 2fr) is placed by features 7 and 8 with `--layout-split`.

### Motion plan (Standard, calm)

| Moment | Trigger | Change | Duration | Easing | Reduced motion |
|---|---|---|---|---|---|
| Button hover, press | pointer | background, colour | `dur-fast-2` | standard | same (colour only) |
| Focus ring | `:focus-visible` | 2 px ring, offset 2 | instant | | same |
| Badge change | state change | background, colour | `dur-mod-1` | standard | same |
| Switch thumb | toggle | transform | `dur-fast-2` | standard | instant |
| Tab active pill | navigation | background, colour; screens swap instantly | `dur-fast-2` | standard | same |
| Fault card arrives | new open fault | opacity 0 to 1, no movement | `dur-mod-2` | enter | appears at once |
| Glow on (tile, card, 3D part) | fault opens | glow 0 to full, then still | `dur-slow-1` | enter | glow at once |
| Back to normal | fault cleared | critical to ok colours cross fade | `dur-slow-1` | standard | instant |
| Live values | each reading | text swaps, no animation | | | same |
| Cause sheet | open / close | translateY + opacity | `dur-mod-2` in, `dur-mod-1` out | enter / exit | opacity only, 150 ms |
| Toast | e.g. alerts on | opacity + 8 px rise | `dur-mod-2` in, `dur-mod-1` out | enter / exit | opacity only |
| 3D camera to the part | "Show on 3D panel" | camera position and target | `dur-slow-2` | standard | jump cut |
| Loading | no data yet | static skeleton + "Connecting…" | none (no shimmer) | | same |

Mechanics: colour changes use CSS transitions on the tokens. Anything that happens on mount or unmount (card arrival, glow on, sheet and toast in and out) uses `@keyframes` written in `theme.css` (`fade-in`, `glow-on`, `sheet-in`, `sheet-out`, `toast-in`, `toast-out`, each with its reduced motion variant), because a transition does nothing on mount and Radix only delays unmount for a running animation. shadcn's generated `animate-in` and `animate-out` classes (from `tw-animate-css`) are replaced with these; `tw-animate-css` is not installed, and no animation library is added for the UI.

### 3D scene style (recorded in `design.md`; built by feature 8)

- **Look**: stylized, matching the 2D card art. Simple geometry, no image textures, no HDR environment map. Cell area `cell` `#24357F` with thin raised cell lines `#3D55B8`; frame `input` `#5A66A8`; junction box and controller box `surface-raised` `#1C2550` (the controller carries a small `brand` dot); wiring `text-subtle` `#8C93C2`.
- **Materials**: `meshStandardMaterial`, roughness about 0.8, metalness 0 (frame up to 0.3). Matte and flat, no gloss.
- **Background**: the canvas is transparent (`alpha: true`, no scene background), so the app ground `#0B1026` shows through.
- **Light**: one hemisphere light (sky `ring` `#8FA6FF`, ground `background` `#0B1026`) plus one white directional key light from the upper front. No real shadows; one static drei `ContactShadows` under the panel (rendered once, `frames={1}`), opacity about 0.35.
- **Glow**: the faulty part's material switches to emissive in `glow-critical` or `glow-warning`, emissive intensity about 1.6, `toneMapped: false`, plus a soft additive halo plane behind it (radial gradient drawn in code, about 1.6 times the part, opacity about 0.35). No post processing. Glow fades on over `dur-slow-1`, then stays still; under reduced motion it appears at once.
- **Parts**: from `faultPart` (AC-10). `cells_shaded` lights the covered cell region, `cells_all` the whole cell area in warning amber, `controller` the ESP32 box on the frame.
- **Performance**: `frameloop="demand"`, pixel ratio capped at 2, antialias on.
- **Direction**: the scene is never mirrored for Arabic; rotate buttons keep their physical meaning, only their order follows the layout.

Numbers marked "about" are starting values for feature 8 to tune on a mid range phone and the projector; the character (matte, transparent, emissive only, still) is fixed.

### Components and their props

All live in `apps/web/src/ui/`, are presentational (no fetching), take typed props, and read their text through `useTranslation`.

| Component | Built from | Key props | States |
|---|---|---|---|
| `Button` | shadcn `button` | `variant: 'primary' \| 'secondary'`, `asChild`, `disabled`, optional trailing icon | default, hover, pressed, focus, disabled |
| `StatusBadge` | shadcn `badge` | `kind: 'online' \| 'connecting' \| 'offline' \| 'night' \| 'demo'`, `offlineSeconds?: number` | one per kind, each with its icon and word |
| `LanguageButton` | `Button` secondary | none (reads and sets the i18n language) | shows the other language's name (`عربي` or `EN`), 44 px tall |
| `Switch` | shadcn `switch` (Radix) | `checked`, `onCheckedChange`, `label` key | off, on, focus |
| `ValueTile` | custom | `metric: 'voltage' \| 'current' \| 'wattage' \| 'temperature' \| 'light'`, `value: number \| null`, `unit: MetricUnit`, `state: 'normal' \| 'fault' \| 'stale' \| 'loading'`, `severity?: Severity`, `staleAt?: string`, `hero?: boolean` | normal, fault, stale ("at 14:33:05"), loading |
| `Skeleton` | shadcn `skeleton`, shimmer removed | size props | static |
| `TabBar` | custom `<nav>` of links | `items: { key, href, icon }[]`, `activeKey` | active, idle, focus |
| `FaultCard` | custom | `fault: FaultDto`, `onShow?: () => void`, `onOpenCause?: () => void` | critical, warning, cleared, demo |
| `PanelThumb` | custom inline SVG | `part: PanelPart \| null`, `severity?: Severity` | lit part or calm |
| `CauseSheet` | shadcn `sheet` (Radix Dialog), side bottom | `fault: FaultDto \| null`, `open`, `onOpenChange`, `onShow?: () => void` | open, closed |
| `Toast` | Radix Toast (`radix-ui`), styled to tokens | `title` (translated text), `duration` 6000 | shown, paused, dismissed |
| `AppShell` | custom | `children`, `header?: ReactNode` | phone (floating tab bar), laptop (tabs in header) |

`TabBar` items are fixed: `live` → `/` (icon `Activity`), `panel` → `/panel` (`Box`), `history` → `/history` (`History`). One `TabBar` renders as the floating bottom bar below `lg` and as an inline row in the header at `lg` and up. Its links point at routes features 7, 8 and 11 add.

**FaultCard content rules**: the meta line is the severity word (or `Back to normal` when cleared, prefixed by `Demo ·` when demo) followed by `formatClock(openedAt)` (or `clearedAt` when cleared). Open card: title `faults.<type>.title`, cause line chosen in this order: `.causeDemo` when `demo`, else `.causeNoLimit` when `limitValue` is null, else `.cause`. Cleared card: title `faults.<type>.cleared`, the line `fault.lasted` with the duration, no cause line, calm colours (`ok`, `border-ok`), no glow. When `onOpenCause` is given the card shows a secondary "Why?" button (`fault.why`); when `onShow` is given, a primary "Show on 3D panel" button with an arrow that flips in RTL. **CauseSheet content**: `Dialog.Title` = the fault title, `Dialog.Description` = the cause line, then the "Show on 3D panel" button; a labelled handle button at the top closes it.

### Component anatomy (from the canvas; px)

| Component | Size and spacing | Type | Radius | Notes |
|---|---|---|---|---|
| `Button` | min height 44, padding inline 20, gap 8 | 15 · 500 | full | full width primary on phone in direction B: min height 48, weight 600 |
| `StatusBadge` | min height 32, padding inline 12, gap 6; dot 8 | small 13 | full | demo: 1 px dashed `demo-dashed` |
| `LanguageButton` | height 44, min width 56, padding inline 14 | 15 | full | secondary colours |
| `Switch` | track 46 × 28, thumb 20, inset 4 (thumb travels 18) | label body 15, gap 10 | full | off: `card` track with 1 px inset `input` ring, thumb `muted-foreground`; on: `brand` track, white thumb |
| `ValueTile` | padding 14 block, 16 inline, gap 6 | label 14 `muted-foreground`; value 26 · 500; unit 14 · 400, gap 4 | 20 | hero spans 2 columns, a row with label at start and value 36 at end |
| `Skeleton` | label bar 60 × 12 (radius 6), value bar 96 × 26 (radius 8) | | | `surface-raised`, static |
| `TabBar` | padding 6, gap 4; item min height 52, gap 3; icon 22 at stroke 1.7 | micro 12 · 500 | bar 28, item 22 | floats 16 from the screen edge and sides; active item `brand` with white text, idle `text-subtle` |
| `FaultCard` | padding 14 (16 in the Live screen), gap 12 (14), border 1 | meta 12 to 13, title card 17 · 600 (15 in compact lists), cause 13 to 14 `cause-text` | 24 | thumbnail 72 × 56 (92 × 72 on the Live screen) |
| `PanelThumb` | viewBox 72 × 56: cells rect x 2, y 8, 68 × 46, radius 5, fill `cell`; grid lines `cell-line` 1.2 at x 19, 36, 53 and y 23, 39 | | part 3 | part boxes: junction box x 27 y 0, 18 × 12; covered cells x 38 y 24, 32 × 30; all cells = the cells rect; wiring x 60 y 46, 10 × 10; controller x 2 y 0, 14 × 8. Lit part takes the glow colour (warning at 55 % alpha) and the thumbnail glow; colours through `currentColor` and `var()`, no hex in the SVG |
| `CauseSheet` | top radius 28, padding 20, handle 36 × 4 inside a 44 px button | title card, body | 28 top | `surface-raised` sheet over `--overlay` |
| `Toast` | min height 44, padding 12 16, gap 12 | body 15 | 20 | `surface-raised`, close button 44 |
| Header (direction B) | padding 18 block start, 20 inline; logo tile 30 (radius 10, sun icon 18) | app name 18 · 600 | | badge and language button at the end, gap 10 |

### Icons (`apps/web/src/ui/icons.ts`, one map, all `lucide-react`, `aria-hidden`)

| Use | Icon |
|---|---|
| Badge online | none (the 8 px `online-dot`) |
| Badge connecting | `LoaderCircle`, static (never spins) |
| Badge offline | `WifiOff` |
| Badge night | `Moon` |
| Badge demo | `FlaskConical` |
| Severity critical | `OctagonAlert` |
| Severity warning | `TriangleAlert` |
| Back to normal | `CircleCheck` |
| Show on 3D panel arrow | `ArrowRight`, with `rtl:rotate-180` |
| Tabs | `Activity`, `Box`, `History` |
| Logo | `Sun` |
| Close (toast, sheet) | `X` |

### Locale keys (`packages/shared/locales/{en,ar}.json`)

English values below; Arabic is drafted by the builder from the canvas copy where it exists, under `"_draft": true`. Placeholders use i18next `{{name}}`; anything numeric is passed as an already formatted string and wrapped in `<bdi dir="ltr">` through `<Trans>`.

- `app.name` "Solar"
- `status.online` "Online" · `status.connecting` "Connecting…" · `status.offline` "Offline · {{seconds}} s" · `status.night` "Night" · `status.demo` "Demo"
- `tabs.live` "Live" · `tabs.panel` "3D panel" · `tabs.history` "History"
- `lang.switch` "عربي" (in `ar.json`: "EN") · `lang.switchLabel` "Switch language"
- `severity.critical` "Critical" · `severity.warning` "Warning" · `fault.backToNormal` "Back to normal" · `fault.demoPrefix` "Demo"
- `fault.lasted` "Lasted {{duration}}" · `fault.why` "Why?" · `actions.showOn3d` "Show on 3D panel" · `actions.allFaults` "All faults" · `actions.turnOnAlerts` "Turn on alerts"
- `alerts.label` "Alerts" · `alerts.on` "Alerts are on"
- `metrics.voltage` "Voltage" · `metrics.current` "Current" · `metrics.wattage` "Power" · `metrics.temperature` "Temperature" · `metrics.light` "Light"
- `tile.at` "at {{time}}"
- `time.s` "{{count}} s" · `time.min` "{{count}} min" · `time.h` "{{count}} h"
- `common.close` "Close" · `common.loading` "Connecting…"
- `faults.<type>.title`, `.cause` ("{{trigger}}, limit {{limit}}"), `.causeNoLimit` ("{{trigger}}"), `.causeDemo` ("Started from the demo button"), `.cleared` for `overheat` ("Junction box is overheating", cleared "Overheating cleared"), `shading` ("Panel is shaded", "Shading cleared"), `low_output` ("Output is low", "Output back to normal"), `panel_cut` ("Wiring is cut", "Wiring reconnected"), `offline` ("Board is offline", "Board is back online"; its `.cause` is "No reading for {{trigger}}")

### Showcase data (`/ui`, dev only)

Sample objects in `apps/web/src/ui/showcase/samples.ts`, typed with the shared DTOs, with times built from local dates (`new Date(2026, 11, 2, 14, 32).toISOString()`) so they show 14:32 on any machine: the spec 0002 golden reading (12.38 V, 0.815 A, 10.09 W, 64.2 °C, 80 % light); one open critical overheat fault (trigger 64.2, limit 60.0, opened 14:32); one open warning shading fault (24 %, limit 30 %, opened 15:10); the overheat fault cleared at 14:35; one demo panel cut fault (opened 16:02); an offline badge at 34 s. Every component appears in every state from AC-5, side by side, under one language and width toggle. Showcase labels come from `ui/showcase/strings.ts`.

### Data model sketch

No persistent data. No database table, column or migration changes. The only new data are static token values and locale strings.

### API surface

No HTTP endpoints. The surface is the component props above plus these modules:

| Module | Exports | Inputs | Outputs |
|---|---|---|---|
| `ui/tokens.ts` | `colors`, `glow`, `radii` | none | readonly objects of the values above |
| `ui/motion.ts` | `durations`, `easings`, `prefersReducedMotion()` | none | ms numbers, bezier tuples, a boolean |
| `ui/fault-part.ts` | `faultPart(type)`, `type PanelPart` | `FaultType` | `PanelPart` |
| `ui/format.ts` | `formatClock(iso, withSeconds?)`, `durationParts(ms)` | ISO string, ms | `14:32` or `14:33:05` (device local, 24 hour, Western digits); `{ h, min, s }` (under 60 s: seconds only; under 1 h: floored minutes only; else hours and minutes, a zero part dropped), rendered through `time.*` keys |
| `@solar/shared` `formatNumber` | `formatNumber(value, unit)` | number, `MetricUnit` | the number alone with `UNIT_DECIMALS` (for example `12.38`); `formatValue` is rewritten to use it, unchanged output |
| `i18n/index.ts` | `initI18n()`, `setLanguage(locale)` | `Locale` | synchronous init with bundled resources; sets i18next language and `<html lang dir>` |
| `ui/live-region.ts` | `announce(text)` | string | writes into the persistent polite region in `AppShell` |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Any component | colours, radii, glow | `theme.css` variables (values from the canvas, table above) |
| Any animation | duration, easing | `--dur-*` and `--ease-*` in `theme.css`; `motion.ts` for code |
| `FaultCard` | severity colours and word | `FaultDto.severity` (from `faultSpec` in shared) |
| `FaultCard` | demo styling and "Demo" word | `FaultDto.demo` |
| `FaultCard` | cleared variant | `FaultDto.clearedAt !== null` |
| `FaultCard` | title | `t('faults.<type>.title')`, or `.cleared` when cleared |
| `FaultCard` | cause line (open only) | `.causeDemo` when `demo`, else `.causeNoLimit` when `limitValue` is null, else `.cause`; `{{trigger}}` = `formatValue(triggerValue, metricUnit, locale)`, `{{limit}}` = `formatValue(limitValue, metricUnit, locale)` (keys from spec 0002) |
| `FaultCard` | time in meta line | `formatClock(openedAt)`, or `formatClock(clearedAt)` when cleared |
| `FaultCard` | "Lasted 3 min" (cleared only) | `durationParts(clearedAt − openedAt)` through `time.*` |
| `FaultCard` thumbnail | lit part | `faultPart(FaultDto.type)` |
| `FaultCard` | announcement on arrival | caller calls `announce(title)` when a new open fault arrives |
| `CauseSheet` | title, cause | the same values as the open `FaultCard` |
| `ValueTile` | number and unit | `formatNumber(value, unit)` (shared) and the `unit` prop, together in one `<bdi dir="ltr">` |
| `ValueTile` | label | `t('metrics.<metric>')` |
| `ValueTile` | which tile glows | caller: the tile whose metric equals `faultSpec(type).metric` of an open fault (shared) |
| `ValueTile` | "at 14:33:05" when stale | `formatClock(staleAt, true)`; caller passes the last reading's `receivedAt` |
| `StatusBadge` | which kind | caller: `isOnline(...)` (shared), `BoardStatus.dark`, `BoardStatus.demo`; "connecting" before the first snapshot |
| `StatusBadge` | offline seconds | `offlineSeconds` prop; caller computes now minus `lastSeenAt` |
| `LanguageButton` | first language | `navigator.language` starts with `ar`, else `en` (feature 14 adds the remembered choice) |
| `Toast` | duration | 6000 ms, fixed by the canvas |
| Showcase | sample values | `ui/showcase/samples.ts` (spec 0002 golden values) |

### Key invariants

- A hex value appears only in `theme.css` and `tokens.ts`, and the two always match (test). Exempt: `vite.config.ts` (manifest colours) and `index.html` (`theme-color` meta), both `#0B1026`. SVGs use `currentColor` and `var()`.
- Glow means a fault: no glow or shadow on anything not in a fault state.
- Severity is never shown by colour alone.
- `faultPart` covers every `FaultType` (compile time `never` check).
- No physical left or right layout class and no non glow shadow in `apps/web/src` (source scan test).
- No user visible string literal in a component; all text comes from the locale files (the showcase's own labels in `ui/showcase/strings.ts` are the one exemption).
- `en.json` and `ar.json` have the same key set (test).
- The showcase is imported only behind `import.meta.env.DEV`, so production never ships it.

### Security model

No data, no auth, no network surface. Fonts are bundled, so no third party font request leaks the user's IP. Nothing in this feature reads or writes user data.

### Configuration required

None. No new environment variables. New dependencies: `tailwindcss` and `@tailwindcss/vite` (v4), `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `@fontsource-variable/rubik`, `i18next`, `react-i18next`, and `vitest` as a dev dependency of `@solar/web`. Not installed: `tw-animate-css` (replaced by our keyframes). shadcn needs a `components.json` (aliases pointing at `@/ui`, CSS at `src/ui/theme.css`, Radix base) and the `@/` path alias in the root `apps/web/tsconfig.json` (shadcn init reads it, though it is references only), in `tsconfig.app.json` and in `vite.config.ts`. `@solar/shared` gains an `exports` entry `"./locales/*": "./locales/*"` and the web tsconfig gets `resolveJsonModule`. Tests run from a separate `apps/web/vitest.config.ts` (node environment, the `@/` alias, no PWA plugin) with a `test` script in `@solar/web`.

### Critical test scenarios

- Happy path: open `/ui` at 390 px, every component in every state matches the canvas; toggle to Arabic and every component mirrors with Western digits, verifies **AC-5**, **AC-6**, **AC-9**
- Token drift: change one hex in `theme.css` only, the Vitest test fails; restore it, verifies **AC-1**
- Source scan: add a `ml-2` class or a raw `300ms` to a component, the scan test fails, verifies **AC-4**, **AC-6**
- Bidi: in Arabic, the voltage tile and the fault cause read `12.38 V` and `64.2 °C` left to right, verifies **AC-6**
- Live region: with a screen reader on, a sample fault arriving on the showcase is announced once, politely, verifies **AC-7**
- Contrast: lower `text-subtle` to a darker shade, the contrast test fails, verifies **AC-1**
- Offline font: install the app, go offline, reload; text stays in Rubik and no font request goes out, verifies **AC-2**
- Keyboard: Tab through the showcase, every control shows the ring and none hides under the tab bar; open the sheet, Esc closes it and focus returns; focus the toast, it does not dismiss, verifies **AC-7**
- Reduced motion: turn on reduced motion in the OS, the sheet only fades and the glow appears at once, verifies **AC-4**
- Exhaustive mapping: add a fake fault type to `FAULT_TYPES`, `faultPart` fails to compile, verifies **AC-10**
- Production build: `pnpm build`, search `apps/web/dist` for `SOLAR_UI_SHOWCASE`, nothing found, verifies **AC-9**
- Authorization: not applicable (no protected surface).

## Build plan

Tracer Bullet: first one thin thread through every layer (theme, font, i18n, a component, the showcase, both directions), then thicken.

1. **Thin thread.** Install Tailwind v4 (`@tailwindcss/vite`), add the `@/` alias (root and app tsconfig, Vite), run shadcn init (Radix base, `components.json` pointing at `src/ui/`), create `theme.css` with the colour roles, aliases and `@theme inline` mapping, add Rubik (Latin and Arabic subset files), add the `./locales/*` export to `@solar/shared`, set up i18next synchronously with `en.json` and `ar.json` holding the `app`, `lang` and `actions` keys, add `setLanguage` with `<html lang dir>` before first render, add `Button` and `LanguageButton`, and the dev only `/ui` route (`main.tsx` imports the showcase lazily when `import.meta.env.DEV` and the path is `/ui`). Check: `/ui` shows both buttons, the language toggle flips LTR and RTL. satisfies **AC-2**, **AC-8**, **AC-9**
2. **Full tokens and the guards.** Add the component level colours, type variables (English, Arabic through `:lang(ar)`, projector at 1024 px), radii, layout, glow, motion variables, the keyframes and the reduced motion block to `theme.css`; write `tokens.ts`, `motion.ts` and `icons.ts`; add `vitest.config.ts` and the tests: token drift, contrast, locale key parity, and the source scan (physical classes, non glow shadows, raw durations and easings, `infinite`). satisfies **AC-1**, **AC-3**, **AC-4**, **AC-6**, **AC-8**
3. **Shell, status and value components.** `AppShell` (width, padding, clearance, live region, toast viewport), `StatusBadge`, `Switch`, `ValueTile` (with hero), `Skeleton`, `TabBar`, `formatNumber` in shared, `format.ts`, and their keys (`status.*`, `tabs.*`, `metrics.*`, `tile.*`, `time.*`, `alerts.*`, `common.*`), each in every state on the showcase in both directions. satisfies **AC-3**, **AC-5**, **AC-6**, **AC-7**, **AC-8**
4. **Fault components.** `fault-part.ts`, `PanelThumb`, `FaultCard` (four variants and the content rules, arrival fade, glow on, cross fade on clear), `announce`, `CauseSheet`, `Toast`, the `severity.*`, `fault.*` and `faults.<type>.*` keys for all five types, and the showcase samples. satisfies **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-8**, **AC-10**
5. **Record and wire in.** Write `apps/web/design.md` (art direction, mandate, rules, anatomy, motion plan, 3D scene style, pointers); set the manifest colours and the `theme-color` meta to `#0B1026`, add `woff2` to the precache pattern, replace the placeholder `index.css` with the theme import and restyle the root screen inside `AppShell`; confirm the `dist` search for `SOLAR_UI_SHOWCASE` is empty. satisfies **AC-2**, **AC-9**, **AC-11**, **AC-12**

## Consequences

**Positive**:
- Later slices compose finished parts; features 6, 7, 8 and 11 spend no time on look or states.
- One source for every colour and timing, guarded by a test, so drift and contrast regressions fail CI instead of reaching the projector.
- The font works offline and on a bad venue network, and no Google request goes out.
- The 3D scene stays cheap (no post processing, render on demand), which protects feature 8's "smooth on a mid range phone" goal.

**Negative / tradeoffs**:
- shadcn copies component source into the repo: you own those files and their updates; the CLI writes defaults that must be retuned to these tokens (radius, colours, transitions, the skeleton shimmer).
- Colour values live in two files (`theme.css`, `tokens.ts`); the test keeps them equal, but every colour change touches both.
- The fault strings start here, earlier than spec 0002 planned (it said feature 6); feature 6 reuses them instead of adding them.
- The emissive glow is less soft than real bloom; on a bright projector it may need a stronger halo, which feature 8 tunes.
- Self hosted fonts add roughly 100 to 200 KB to the first install (Latin and Arabic woff2), precached once.

**Neutral**:
- New dependencies (listed in *Configuration required*) and a `components.json`.
- Vitest joins `@solar/web` (until now only shared and server had tests).
- `@solar/shared` changes slightly: a `formatNumber` helper (with `formatValue` rewritten on top of it, same output, so its existing tests still pass) and a `./locales/*` export.
- React Router is still not added; the showcase uses a path check in `main.tsx`, and the real tab links point at routes features 7, 8 and 11 add.

## Follow-up

- [ ] Feature 14 reviews every Arabic string drafted here (`packages/shared/locales/ar.json`), including the canvas copy.
- [ ] Feature 8 tunes the "about" values in *3D scene style* on a real mid range phone and the projector, then records the final numbers in `design.md`.
- [ ] Test the dark theme and the projector type scale on the real projector at the defense rehearsal (feature 16).
- [ ] `/sync` after the build: add shadcn, Radix, lucide, Fontsource, Vitest and the `design.md` pointer to `apps/web/AGENTS.md` (stack and key files), and add the newly installed skills `shadcn`, `lucide-icons` and `react-i18next` to its `## Agent skills` (web only, so the nested file, not root). No credible skill exists for Radix or Fontsource.
- [ ] Update spec 0002's note on the fault locale keys: they now start in feature 4, not feature 6.
