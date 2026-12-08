# Verify: Arabic and English · spec 0011 · updated 2026-12-05
_Steps derived from spec 0011 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Already seen by `/develop` in a laptop browser against the dev server (not a substitute for the phone steps): a tap on the language button saved `solar.lang = ar`, flipped `<html dir>` and set the Arabic tab title; a reload opened straight in Arabic; Live, 3D panel, History, two fault pages and `/ui` at 390 px and 1024 px had no sideways scroll and no clipped text; dates (`4 ديسمبر 2026 • 20:49:34`) and durations (`3 س 12 د`, `16 ث`) read in Arabic order; English kept `4 Dec 2026 • 20:49:34` and `16 s`.

Found and fixed during the pass: locale `<bdi>` and `Ltr` forced left to right, which scrambled runs holding an Arabic unit or month ("3 د 12 س" for 3 h 12 min). They are now plain `<bdi>` (`Isolate`), whose direction comes from the first strong letter. `formatValue` also printed a Latin `s` for the offline cause and now uses `time.s`.

Seen but left alone (not a language issue, the same in English): with the offline fault focused, the camera frames the ESP32 box and the panel's far edge is cut by the scene card; on `/panel` at 390 px the voltage and current labels sit past the card's edge.

## UI / manual (installed app on the phones, and the projector)
- [ ] Fresh install (or cleared site data), phone in English → app opens in English; phone in Arabic → app opens in Arabic → AC-1
- [ ] In the installed app, tap the language button → every visible screen switches at once; close it from the app switcher, reopen → it opens in the saved language even though the phone language differs → AC-2
- [ ] Open `/ui?lng=ar`, then open the app at `/` → it opens in the saved (or device) language, not Arabic from the showcase → AC-3
- [ ] DevTools (or Safari Web Inspector): `localStorage.setItem('solar.lang','de')`, reload → device language applies, no error → AC-3
- [ ] With alerts on, switch to Arabic, close and reopen, press the demo button → the push arrives in Arabic; switch to English, reopen, demo again → the push arrives in English → AC-4
- [ ] Look at the tab or task switcher title in both languages → "Solar Fault Monitor" and "مراقب أعطال اللوح الشمسي", and `<html lang dir>` matches → AC-5
- [ ] Send a push with a broken payload (for example `web-push send-notification` with body `x`) → a notification titled `Solar` with the English line and the Arabic line, each reading in its own direction → AC-6
- [ ] In Arabic at 390 px on each phone: Live, 3D panel, History (with a multi hour fault), a fault page from a push, and `/ui` → right to left, nothing overlapping, clipped or out of order; `12.41 V`, `62.4 °C`, `20:49:56` read left to right; `3 س 12 د`, `31 ث`, `4 ديسمبر 2026` read in Arabic order → AC-11
- [ ] Same screens on the projector (1024 px and up) from the back of the room → AC-11
- [ ] Read every Arabic screen and push once against the approved table in `rationale.md`, including the glossary terms (اللوح, الجهاز, عطل) → AC-9

## Commands
- [ ] `corepack pnpm --filter @solar/web test` → locale parity, no `_draft`, reviewed key list both ways, `startLocale`, `readStoredLocale` / `saveLocale`, `chooseLanguage`, showcase never saves, extended source scan → AC-1 to AC-3, AC-5, AC-7, AC-8, AC-10
- [ ] `corepack pnpm --filter @solar/shared test` → `formatValue(31.9, 's', 'ar')` is `32 ث` → AC-11
- [ ] `corepack pnpm check` → lint, format, typecheck clean
- [ ] Add a key to `ar.json` only (or to both files without listing it) → the reviewed list test fails and names it; remove it → green → AC-8
- [ ] Add `float-left` (or a lone `translate-x-2`) to any component → the source scan fails naming the file; remove it → green → AC-10

## Value sourcing
- [ ] Start language (`readStoredLocale()` else `navigator.language` through `startLocale`): vary saved `ar` / `en` / none / invalid against device `ar-JO`, `en-US`, `fr`
- [ ] New language on tap (`otherLocale(currentLocale())`): tap twice → back to the first language
- [ ] Saved value (`saveLocale`): after each tap, `localStorage['solar.lang']` equals the shown language
- [ ] `<html lang dir>` (`DIRECTION` map): `ar` / `rtl` and `en` / `ltr` after boot and after each tap
- [ ] Tab title (`app.title`): matches the active language after boot and after each tap
- [ ] Push subscription `locale` (`currentLocale()` in `use-alerts.ts`): DevTools Network on a switch with alerts on → the subscribe request carries the new locale
- [ ] Push text (subscription's stored `locale`, `pushText`): demo fault after each switch, text in that language, `ث` for seconds in Arabic
- [ ] Fallback notification (constants in `sw.ts`): the broken payload step above
- [ ] Arabic strings (approved column of the review table): spot check ten rows, including every row that had a suggestion
- [ ] Reviewed keys (`ar.reviewed.json`): 109 keys, same set as `ar.json`
- [ ] Home Screen name (manifest, unchanged): "Solar" under the icon in both languages
- [ ] Digits (Western in both languages, `numberingSystem: 'latn'`): no Arabic Indic digits on any screen or push

## Acceptance criteria coverage
- AC-1 · fresh install steps, `startLocale` test, start language row
- AC-2 · switch and reopen step, `chooseLanguage` test, saved value row
- AC-3 · showcase and invalid value steps, `readStoredLocale` / showcase tests
- AC-4 · push after switch and reopen step, push subscription and push text rows
- AC-5 · title step, `chooseLanguage` test, title and `<html>` rows
- AC-6 · broken payload step, fallback row
- AC-7 · web test command (parity, no `_draft`)
- AC-8 · reviewed list test and the add a key step
- AC-9 · read against the table step, Arabic strings row
- AC-10 · source scan test and the add a class step
- AC-11 · 390 px and projector steps, `formatValue` test
