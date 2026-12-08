---
name: Solar, Night tiles
source: design canvas https://claude.ai/artifact/Pfau3QHHUiiUDPdejXbTxi (direction B, approved 2026-12-02)
spec: docs/specs/0004-design-system-ui-foundation/index.md
theme: dark only
tokens:
  css: src/ui/theme.css
  code: src/ui/tokens.ts (colours, glow, radii) and src/ui/motion.ts (durations, easings)
showcase: /ui in `pnpm dev`
---

# Solar design system

This file is the art direction. Every value (colour, size, radius, glow,
duration, easing) lives in [src/ui/theme.css](src/ui/theme.css), mirrored for
code in [src/ui/tokens.ts](src/ui/tokens.ts) and [src/ui/motion.ts](src/ui/motion.ts).
A test fails if those files drift apart, so read values there, never here.

## Character

Night tiles. A calm, deep blue night where the panel's state sits on soft
rounded tiles, and a fault is the only thing that glows. It should feel like a
quiet instrument at rest, then point at one part the moment something is wrong.
Rubik in both scripts, numbers in tabular digits, generous radii, no hard edges.

## Build mandate

- **Glow means a fault.** Only `shadow-glow-critical` and `shadow-glow-warning`
  exist, and only on a tile, card part or 3D part in a fault state. Nothing
  else casts a shadow; depth comes from the three surface steps
  (`background`, `card`, `surface-raised`).
- **Severity is never colour alone.** Every state carries its icon and its word
  (Critical, Warning, Demo, Back to normal).
- **One look, both directions.** Arabic lays out right to left with logical
  utilities (`ms`, `pe`, `start`, `end`) and `rtl:` variants. Never a physical
  left or right class (a test scans for them). Numbers with units and times sit
  in one `<bdi dir="ltr">`, so `12.38 V` reads the same in both languages, with
  Western digits.
- **All text from the locale files.** Components read strings through
  `useTranslation`; a sentence with a number uses `<Trans>` and the
  `bidiComponents` map. Only the showcase keeps its own labels.
- **Use the components.** Later features place what is in `src/ui/`; they do
  not restyle a button, card or badge. A new need becomes a new component here,
  with all its states on the showcase.
- **Calm motion.** Only the token durations and easings, no loops, no pulse,
  nothing that flashes, no horizontal motion (so nothing needs to flip).

## Composition

- **App frame (`AppShell`)**: header with the logo tile and app name at the
  start, status badge and language button at the end. Content is centred with a
  max width per breakpoint (phone, tablet, laptop layout variables) and the phone
  side padding. Below 1024 px the tab bar floats above the bottom edge and the
  content keeps the tab bar clearance below it, so focus never hides under the
  bar; at 1024 px and up the tabs move into the header.
- **Live screen (direction B)**: status line in the title role, then the open
  fault card at the Live size, then the full width primary "Show on 3D panel",
  then the tile grid with the power tile as the two column hero.
- **Grid**: two tile columns on a phone, three on a tablet. The laptop split
  view (3D panel and readings) uses `--layout-split`, placed by features 7 and 8.
- **Projector**: at 1024 px and up the type scale grows (the projector values),
  so the defense demo reads from the back of a room.

## Type

Rubik variable, bundled with the app (Latin and Arabic files only) and
precached, so it renders offline and never calls a font CDN. System sans is the
fallback while it loads. Roles, each a utility over a pair of CSS variables:

| Utility | Use |
|---|---|
| `text-display` | Hero value (power) |
| `text-title` | Status line, page titles |
| `text-value` | Tile values |
| `text-card-title` | Fault card and sheet titles |
| `text-body` | Body copy, buttons |
| `text-label` | Tile labels and units |
| `text-small` | Meta lines, badges, cause lines |
| `text-micro` | Tab labels, captions |
| `text-wordmark` | The app name in the header |

Arabic takes taller line heights through `:lang(ar)`, letter spacing 0, no
uppercase, no italic. Emphasis is weight 600 in both scripts. The card and
wordmark roles are named `text-card-title` and `text-wordmark` (not
`text-card` and `text-brand`) because `card` and `brand` are colour names, and
Tailwind would apply both.

## Components (`src/ui/`)

| Component | Rules |
|---|---|
| `Button` | Pill, 44 px minimum. `primary` (light pill, dark text) for the one main action; `secondary` (raised surface) for the rest; `size="block"` is the full width phone primary. Disabled is the raised surface with subtle text, never opacity. |
| `StatusBadge` | Online (dot), Connecting (static loader, never spins), Reconnecting (static refresh icon, the phone's own link is down), Offline with seconds, Night, Demo (dashed border). |
| `LanguageButton` | Shows the other language's name and switches `lang` and `dir` with it. |
| `Switch` | Off: card track with an input boundary; on: brand track, white thumb. The thumb moves to the end, so it flips in Arabic. |
| `ValueTile` | Normal, fault (glows in the severity colour), stale (subtle text and "at 14:33:05"), loading (static skeleton). Values swap with no animation. |
| `TabBar` | Live, 3D panel, History. Active is the brand pill. |
| `FaultCard` | Critical, warning, cleared (calm ok colours, "Lasted …", no glow), demo (dashed border, "Demo ·"). Title, cause line and buttons follow the content rules in spec 0004. |
| `PanelThumb` | The panel drawing with the faulty part lit (`faultPart`). Physical, never mirrored. |
| `CauseSheet` | Bottom sheet with a visible title and description, a labelled handle button, Esc to close, focus back to the opener. |
| `Toast` | Polite, 6 s, pauses on hover and focus, close button. Mounted once in `AppShell`. |

Exact sizes per component are in the *Component anatomy* table of spec 0004 and
in the components themselves.

## Motion plan (Standard, calm)

Durations and easings are the `--dur-*` and `--ease-*` tokens; mount and
unmount moments use the keyframes in `theme.css`. Under reduced motion each
moment takes its last column.

| Moment | Change | Duration · easing | Reduced motion |
|---|---|---|---|
| Button hover, press | background, colour | `dur-fast-2` · standard | same |
| Focus ring | 2 px `ring`, offset 2 | instant | same |
| Badge change | background, colour | `dur-mod-1` · standard | same |
| Switch thumb | transform | `dur-fast-2` · standard | instant |
| Tab active pill | background, colour; screens swap instantly | `dur-fast-2` · standard | same |
| Fault card arrives | opacity only, no movement (`animate-fade-in`) | `dur-mod-2` · enter | at once |
| Glow on | glow from nothing to full, then still (`animate-glow-on`) | `dur-slow-1` · enter | at once |
| Back to normal | critical to ok colours cross fade | `dur-slow-1` · standard | instant |
| Live values | text swaps, no animation | | same |
| Cause sheet | rise and fade (`animate-sheet-in` / `-out`) | `dur-mod-2` in, `dur-mod-1` out | fade only |
| Toast | fade and small rise (`animate-toast-in` / `-out`) | `dur-mod-2` in, `dur-mod-1` out | fade only |
| 3D camera to the part | position and target | `dur-slow-2` · standard | jump cut |
| Loading | static skeleton and "Connecting…" | none | same |

The one orchestrated moment is a fault arriving: the card fades in, its part
glows on, and its title is announced once through `announce()`.

## 3D scene style (built by feature 8)

- **Look**: stylized, matching the 2D card art. Simple geometry, no image
  textures, no HDR environment map. Cell area in `cell` with thin raised cell
  lines in `cellLine`; frame in `input`; junction box and controller box in
  `surfaceRaised` (the controller carries a small `brand` dot); wiring in
  `textSubtle`. Read the colours from `tokens.ts`.
- **Materials**: `meshStandardMaterial`, roughness about 0.8, metalness 0
  (frame up to 0.3). Matte and flat, no gloss.
- **Background**: transparent canvas (`alpha: true`, no scene background), so
  the app ground shows through.
- **Light**: one hemisphere light (sky `ring`, ground `background`) and one
  white directional key light from the upper front. No real shadows; one static
  drei `ContactShadows` under the panel (`frames={1}`), opacity about 0.35.
- **Glow**: the faulty part's material turns emissive in `glowCritical` or
  `glowWarning`, emissive intensity about 1.6, `toneMapped: false`, plus a soft
  additive halo plane behind it (radial gradient drawn in code, about 1.6 times
  the part, opacity about 0.35). No post processing. The glow fades on over
  `durations.slow1` and then stays still; under reduced motion it appears at once.
- **Parts**: from `faultPart` (shared with the thumbnail). `cells_shaded` lights
  the covered cell region, `cells_all` the whole cell area in warning amber,
  `controller` the ESP32 box on the frame.
- **Performance**: `frameloop="demand"`, pixel ratio capped at 2, antialias on.
- **Direction**: never mirrored for Arabic; rotate buttons keep their physical
  meaning, only their order follows the layout.

Values marked "about" are starting points for feature 8 to tune on a mid range
phone and the projector; record the final numbers here. The character (matte,
transparent, emissive only, still) is fixed.

## Do's and don'ts

- Do read every value from the tokens; a missing one is added to `theme.css`
  and `tokens.ts` together.
- Do show every new component in every state on `/ui`, in both languages.
- Don't add a shadow, a looping animation, a raw duration or a hex colour in a
  component (tests fail).
- Don't split a number from its unit into separate flex children.
- Don't load fonts from a CDN.
