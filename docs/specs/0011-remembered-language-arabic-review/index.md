# 0011. Remember the language and review the Arabic

**Date**: 2026-12-05
**Status**: In Progress

## Summary

The app already speaks Arabic and English (spec 0004) and sends each push in its subscriber's language (spec 0005). This spec finishes feature 14 in three parts. First, the language you pick with the button is saved on the phone (in `localStorage`, the browser's small key and value store) and used on every later open. Until you tap the button, the app keeps following the phone's own language. Second, every Arabic string gets a recorded review: a table in `rationale.md` lists the English, the drafted Arabic and a suggested fix. You approve it, the approved text goes into `ar.json`, and a test then refuses any new Arabic key that hasn't been reviewed. Third, the few places that are still English only (the tab title and the service worker's fallback notification) get both languages, and the right to left guard test covers more physical utilities. Nothing changes on the server or in the database.

## Requirements

**User stories**:
- As the panel owner, I want the app to open in the language I last picked, so that I don't have to switch every time I open it.
- As an Arabic reader, I want every screen, notification and title in clear, consistent Arabic laid out right to left, so that the app feels native.
- As the student defending this project, I want a recorded review of the Arabic text and a test that keeps it reviewed, so that I can show the committee the translation was checked, not guessed.

**Acceptance criteria**:
- **AC-1**: On an open with no saved choice, the app starts in Arabic when `navigator.language` starts with `ar` (any case), else in English. This is unchanged from spec 0004.
- **AC-2**: Tapping the language button switches every visible screen at once and saves the new language under the `localStorage` key `solar.lang` (value `ar` or `en`). On every later cold start, the app opens in the saved language before the first screen draws, whatever the phone's language is.
- **AC-3**: Nothing is saved until the button is tapped. The `/ui` showcase `?lng=` parameter never saves. A saved value that is missing, isn't `ar` or `en`, or can't be read (storage throws) is ignored, and AC-1 applies. A save that throws (storage full or blocked) still switches the language for that session, with no error shown.
- **AC-4**: Push text follows the saved language. On every open, and on every switch while alerts are on, the app sends its current language with the push subscription (the existing spec 0005 behaviour). So after a switch and a reopen, the next push arrives in the saved language.
- **AC-5**: `<html lang dir>` and `document.title` follow the active language at boot and on every switch. The title comes from a new locale key `app.title` ("Solar Fault Monitor", and the approved Arabic).
- **AC-6**: The service worker's fallback notification (shown when a push payload can't be read) has the title `Solar` and a body with the English line and the Arabic line together, with notification `dir` set to `auto` and no `lang`. Every push still shows a notification.
- **AC-7**: `en.json` and `ar.json` hold the same keys, none empty (the existing parity test stays green), and `ar.json` no longer has a `_draft` field.
- **AC-8**: `packages/shared/locales/ar.reviewed.json` lists every reviewed Arabic key path. A Vitest test fails and names every Arabic key missing from that list, and every listed key that no longer exists in `ar.json`.
- **AC-9**: Every Arabic string in `ar.json` matches the row you approved in the review table (`rationale.md`, *Arabic review table*). That includes the glossary terms used the same way everywhere: panel, board and fault.
- **AC-10**: The source scan test also fails on `float-left`/`float-right`, `clear-left`/`clear-right`, `origin-left`/`origin-right` and their corner forms, and `bg-left`/`bg-right`. It also fails on any file that uses a `translate-x` class without an `rtl:` `translate-x` partner in the same file.
- **AC-11**: In Arabic, the Live, 3D panel, History and fault screens, and the `/ui` showcase, all lay out right to left with no overlapping, clipped or wrongly ordered text at 390 px wide and at the projector width (1024 px and up). Numbers and units read left to right inside their `<bdi>`.

## Decision

**Chosen option**: Option 1: save the choice in `localStorage`, review the Arabic with a table you approve, and guard it with a reviewed key list.

The language choice lives in `localStorage` on the device, written only by a button tap and read synchronously before the first render. The Arabic text is approved row by row in a review table, then locked by a reviewed key list test.

**Implementation skills**: `i18next-localization` (`i18next/i18next-cli`, `.claude/skills/i18next-localization/`) · `react-i18next` (`yildizberkay/skills`, `.claude/skills/react-i18next/`) · `tailwind-4-docs` (`lombiq/tailwind-agent-skills`, `.claude/skills/tailwind-4-docs/`)

## Feature design

**Data model sketch**: no database change. On the device, one `localStorage` entry:

| Key | Value | Written by | Read by |
|---|---|---|---|
| `solar.lang` | `ar` or `en` | `chooseLanguage` (button tap only) | `initI18n` at boot |

In the repo, one new data file: `packages/shared/locales/ar.reviewed.json`, a sorted JSON array of the dotted key paths you have reviewed (for example `"faults.overheat.title"`), exported from `@solar/shared` like the locale files.

**State**: no saved choice (follows the device) → a tap → saved choice (wins on every later open). There's no way back to "follow the device" except clearing the site data. That's fine for this project.

**Module surface** (web, `apps/web/src/i18n/`):

| Module | Exports | Notes |
|---|---|---|
| `stored-locale.ts` (new, the one edge module that touches storage) | `readStoredLocale(): Locale \| null`, `saveLocale(locale): void` | both wrap `localStorage` in `try`, read returns `null` on throw or an invalid value, save ignores a throw |
| `index.ts` | `startLocale(stored, deviceLanguage): Locale` (pure, replaces `firstLocale`), `setLanguage` (unchanged meaning: switch, no save), `chooseLanguage(locale)` (new: `setLanguage` then `saveLocale`), `initI18n()` | `initI18n` default becomes `startLocale(readStoredLocale(), navigator.language)`; `applyToDocument` also sets `document.title = i18n.t('app.title')` |
| `ui/language-button.tsx` | `LanguageButton` | calls `chooseLanguage` instead of `setLanguage` |
| `ui/showcase/params.ts` | unchanged | keeps calling `setLanguage`, so `?lng=` never saves (AC-3) |
| `sw.ts` | fallback constants | `FALLBACK_BODY` holds both lines, `dir: 'auto'`, no `lang` |

**Shared** (`packages/shared/`): `ar.reviewed.json` and its `./locales/*` export. One new key `app.title` in both locale files.

**Value sourcing**:

| Action | Value | Source |
|---|---|---|
| Boot | start language | `readStoredLocale()` when valid, else `navigator.language` through `startLocale` |
| Tap the language button | new language | `otherLocale(currentLocale())`, as in spec 0004 |
| Tap the language button | saved value | the same new language, through `saveLocale` |
| `<html lang dir>` | `lang`, `dir` | active language, `DIRECTION` map (spec 0004) |
| Tab title | `document.title` | `app.title` in the active language |
| Push subscription | `locale` | `currentLocale()` sent by `use-alerts.ts` on open and on `languageChanged` (spec 0005) |
| Push text | title, body | the subscription's stored `locale` on the server (spec 0005, `pushText`) |
| Fallback notification | title, body | constants in `sw.ts` (both languages, no storage read) |
| Arabic strings | every value in `ar.json` | the approved column of the review table in `rationale.md` |
| Reviewed keys | the list | `ar.reviewed.json`, written when the review is applied |
| Home Screen name | `name`, `short_name` | the manifest in `vite.config.ts`, unchanged, English (a brand name) |
| Digits | in numbers, times, dates | Western digits in both languages (spec 0004; `formatShortDate` uses `numberingSystem: 'latn'`) |

**Key invariants**:
- Only `chooseLanguage` writes `solar.lang`, and only from a user tap.
- Storage is read once, synchronously, inside `initI18n`, before React renders. No hook reads it later.
- Every storage access sits in `stored-locale.ts`. Everything else in `i18n/` stays pure.
- `ar.json` and `ar.reviewed.json` change together: a new Arabic key enters the list only after you have reviewed it.
- The 3D scene is never mirrored, and the rotate buttons keep their physical meaning (spec 0004).

**Security model**: no new data leaves the phone. The saved value is a public preference, not personal data. The push subscription already carries the locale (spec 0005).

**Configuration required**: none. No new env vars, no new dependencies.

**Critical test scenarios**:
- Unit, `startLocale`: stored `ar` with device `en-US` gives `ar`. Stored `null` with device `ar-JO` gives `ar`. Stored `null` with device `fr` gives `en`. Verifies **AC-1**, **AC-2**
- Unit, `readStoredLocale`: `"de"`, `""` and a throwing `getItem` all give `null`. `saveLocale` with a throwing `setItem` doesn't throw. Verifies **AC-3**
- Unit, the language button: a tap saves the other language and flips `<html dir>`. Showcase params never call `saveLocale`. Verifies **AC-2**, **AC-3**, **AC-5**
- Locale tests: parity, no `_draft`, every Arabic key is in `ar.reviewed.json` and every listed key exists. Verifies **AC-7**, **AC-8**
- Source scan: the extended physical patterns, and the `translate-x` pairing (the switch passes). Verifies **AC-10**
- Manual (`/check verify`, installed app): switch to Arabic, close it from the app switcher, reopen, and it opens in Arabic. Trigger a demo fault, and the push is in Arabic. Verifies **AC-2**, **AC-4**
- Manual: every screen in Arabic at 390 px and on the projector. Verifies **AC-11**

## Build plan

Tracer Bullet: first the remembered choice end to end (storage, boot, button, push), then the leftover English spots and the guard, then the review, which waits on your approval.

1. [x] **Thin thread, the remembered choice.** Add `stored-locale.ts`. Replace `firstLocale` with the pure `startLocale(stored, device)` and update its tests. Add `chooseLanguage`, and use it in `LanguageButton`. Make `initI18n` read the stored value. Add the unit tests. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
2. [x] **Title and fallback.** Add `app.title` to both locale files (Arabic from the review table). Set `document.title` in `applyToDocument`. Make the `sw.ts` fallback bilingual with `dir: 'auto'`. Satisfies **AC-5**, **AC-6**
3. [x] **Extend the right to left guard.** Add the float, clear, origin and bg patterns and the `translate-x` pairing check to `ui/source-scan.test.ts`. Satisfies **AC-10**
4. [x] **Review the Arabic (needs you).** Fill the *Your call* column of the review table in `rationale.md`. Feature 11's (fault history) keys are already in it, so apply this after feature 11's strings are final. Satisfies **AC-9**
5. [x] **Apply the review.** Write the approved Arabic into `ar.json`. Remove `_draft` (from `ar.json`, `resources.ts` and the `locales.test.ts` draft case). Create `ar.reviewed.json` with every key, export it from `@solar/shared`, and add the reviewed list test. Run `corepack pnpm typecheck` and the tests. Satisfies **AC-7**, **AC-8**, **AC-9**
6. [x] **Right to left pass.** Walk every screen in Arabic at 390 px and 1024 px, fix any spacing or wrapping that the longer approved strings cause, and write the `verify.md` steps. Satisfies **AC-11**

## Consequences

**Positive**:
- The app opens in your language every time, with no flash of the wrong one.
- The committee sees a recorded, approved Arabic review, and a test that keeps new keys honest.
- No server, database or dependency change.

**Negative / tradeoffs**:
- On iPhone, the installed Home Screen app and Safari keep separate storage. A choice made in Safari doesn't carry into the installed app, so pick the language inside the installed app.
- Once you tap, the app stops following the phone's language. Changing the phone to Arabic later won't switch the app back. Only the button, or clearing site data, does.
- The reviewed list tracks keys, not text. If you edit an already reviewed Arabic string, the test won't notice, so review that edit in its diff.
- Every later feature that adds a key now has one more step: review its Arabic and add it to `ar.reviewed.json`.
- The Home Screen name stays English ("Solar") for Arabic readers too.

**Neutral**:
- The 16x2 LCD on the board stays English. Its character set has no Arabic glyphs, and it's out of scope for this feature.
- `firstLocale` is renamed `startLocale` and gains a parameter. Its two callers (`initI18n`, its test) change with it.

## Follow-up

- [ ] `live.faults` reads "1 problems" in English for a single fault. The review table suggests a count form that avoids plurals in both languages ("Faults: {{number}}"). Confirm it in the table.
- [ ] Spec 0004 Follow-up "Feature 14 reviews every Arabic string" closes when build step 5 lands.
- [ ] `/sync` after the build: add to `apps/web/AGENTS.md` that a new Arabic key must be reviewed and added to `ar.reviewed.json`, and that only `chooseLanguage` saves the language.

## Rationale

Reasoning, options and the Arabic review table: see [rationale.md](rationale.md).
