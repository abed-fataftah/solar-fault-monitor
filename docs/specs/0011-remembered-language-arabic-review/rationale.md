# 0011. Remember the language and review the Arabic: rationale

## Context

Spec 0004 built the bilingual foundation: i18next starts synchronously with both languages bundled, `<html lang dir>` follows the language, and the language button switches it. It deliberately left two things for feature 14. The first open follows the phone's language, but nothing remembers a choice ("feature 14 adds the remembered choice"). And every Arabic string was drafted by the builder under `"_draft": true` and still needs a review. Spec 0005 already sends each push in its subscription's language, and the app updates that language on every open and every switch.

The app is a PWA (a web app installed to the Home Screen) with no accounts. One person and one board use it, and the committee watches it on a phone and a projector. So any memory of the choice has to live on the device, and it has to be readable before the first screen draws, or the app would flash English and then jump to Arabic.

The Arabic review matters beyond the app. This is a graduation project, and the report and defense need to show that the Arabic was checked, not machine guessed. Strings will also keep arriving (feature 11, the fault history, added about 20 keys, and evaluation and the demo may add more), so a one time review goes stale unless something enforces it.

A few spots sit outside i18next today: the PWA manifest name (read once at install), the static `<title>`, and the service worker's fallback notification, which can't read `localStorage` at all.

## Options considered

### Option 1: `localStorage`, a review table you approve, and a reviewed key list test

Save the choice under one `localStorage` key, written only on a tap and read synchronously in `initI18n`. Review the Arabic in a table with the English, the draft, and a suggestion, approved row by row. Then lock it with a JSON list of reviewed keys that a test checks.

**Pros**:
- Synchronous and available before the first render, so there's no flash. No network, no server change.
- The review leaves a durable record for the report, and the list test turns "reviewed" into something CI checks.
- Tiny surface: one edge module and one data file.

**Cons**:
- On iPhone, the installed app and Safari keep separate storage.
- The list tracks keys, not text, so editing a reviewed string isn't caught.

### Option 2: `localStorage` plus the server

The same local save, and the language is also stored next to the push subscription and restored from the server when local storage is empty.

**Pros**:
- Survives clearing site data or reinstalling, if the same push subscription comes back.

**Cons**:
- A boot time network read, or a second render after it. The restore rarely works anyway, because a reinstall creates a new push subscription.
- With no accounts, there's no identity to restore against, only a subscription endpoint.

### Option 3: a cookie

Store the choice in a cookie instead of `localStorage`.

**Pros**:
- The server could read it on any request.

**Cons**:
- Sent with every API call for nothing (the server never renders pages), with the same per device reach as `localStorage`.

### Option 4: review by editing `ar.json` directly, with a whole file flag

You fix the file yourself, the `_draft` flag comes off, and any later key sets the flag again.

**Pros**:
- Fastest, with no table.

**Cons**:
- No record of what changed or why, which is weak evidence for the committee. And a whole file flag can't say which key is unreviewed.

## Rationale

Option 1 fits the forces here. The PWA has no accounts and the choice must exist before the first paint, so device storage read synchronously is the only option that avoids a flash. `localStorage` is the simplest such store. A cookie adds traffic for nothing, and a server copy adds a boot read that rarely helps. Saving only on a tap keeps "remembered" honest: until you choose, the app keeps respecting the phone's language, and after you choose, your choice wins.

The review is a table because the committee and the report benefit from evidence, and because a native reader (you) approving each row beats a builder's draft. The reviewed key list makes the review last. New keys from later features fail the test until they're reviewed. The runner up was a Vitest file snapshot of `ar.json`, which would also catch edits to reviewed text. But a snapshot updates with one `-u` flag, which makes "reviewed" too easy to fake, and it fails on harmless reordering. The key list is explicit and readable.

The leftover spots follow the same logic, at the lowest cost. The manifest name stays "Solar", a brand name that fits under the icon. The service worker's fallback carries both languages, because it can't read `localStorage` and almost never shows. Mirroring the choice into IndexedDB (a database inside the browser) just for that rare case would add a second store to keep in sync. The tab title comes from a new `app.title` key. The right to left guard from spec 0004 already blocks the common physical classes, so it grows to cover float, clear, origin, bg position and unpaired `translate-x`, the ones still able to slip through.

## Glossary (use these the same way in every string)

| English | Arabic | Why |
|---|---|---|
| solar panel, panel | اللوح الشمسي، اللوح | the physical panel and the 3D model |
| board (Uno + ESP32) | الجهاز | `اللوحة` differs from `اللوح` by one letter and is easy to misread; `الجهاز` (the device) can't be confused |
| fault | عطل، أعطال | never `مشكلة` |
| alert, notification | تنبيه، التنبيهات | |
| demo | تجربة | badge and prefix |
| voltage, current, power | الجهد، التيار، القدرة | |
| temperature | الحرارة | short form for the tile |
| shading | التظليل | |
| junction box | صندوق التوصيلات | |
| limit | الحد | |
| units | V, A, W, °C, % stay Latin (spec 0004); time units are your call below | |

## Arabic review table

Style: simple Modern Standard Arabic, short like phone system messages. Placeholders (`{{name}}`) and `<bdi>` tags stay exactly as they are.

**How to review**: in the *Your call* column, write `ok` to take the *Suggested* text (or the draft, when *Suggested* is `=`), or write your own Arabic. When every row has a call, `/develop arabic and english` applies them (build steps 5 and 6). The table reflects `ar.json` on 2026-12-05, including feature 11's uncommitted keys. If those keys change before the review, run `/architect` to refresh the table.

| Key | English | Draft Arabic | Suggested | Note | Your call |
|---|---|---|---|---|---|
| app.name | `Solar` | `Solar` | = |  | |
| status.online | `Online` | `متصل` | = |  | |
| status.connecting | `Connecting…` | `جارٍ الاتصال…` | = |  | |
| status.reconnecting | `Reconnecting…` | `جارٍ إعادة الاتصال…` | = |  | |
| status.offline | `Offline · <bdi>{{seconds}} s</bdi>` | `غير متصل · <bdi>{{seconds}} s</bdi>` | `غير متصل · <bdi>{{seconds}} ث</bdi>` | Arabic unit ث (seconds), see time.s | |
| status.night | `Night` | `ليل` | = |  | |
| status.demo | `Demo` | `تجربة` | = |  | |
| live.allNormal | `All normal` | `كل شيء طبيعي` | = |  | |
| live.waiting | `Waiting for the first reading` | `بانتظار أول قراءة` | = |  | |
| live.faults | `{{number}} problems` | `عدد المشاكل: {{number}}` | `عدد الأعطال: {{number}}` | glossary: fault is عطل, not مشكلة. English "1 problems" is wrong for one fault; suggest en "Faults: {{number}}" | |
| tabs.live | `Live` | `مباشر` | = |  | |
| tabs.panel | `3D panel` | `اللوح` | = |  | |
| tabs.history | `History` | `السجل` | = |  | |
| panel.sceneLabel | `3D model of the solar panel` | `نموذج ثلاثي الأبعاد للوح الشمسي` | = |  | |
| panel.rotateLeft | `Rotate left` | `تدوير لليسار` | = |  | |
| panel.rotateRight | `Rotate right` | `تدوير لليمين` | = |  | |
| panel.resetView | `Reset view` | `إعادة ضبط العرض` | = |  | |
| panel.openFaults | `Open faults` | `الأعطال المفتوحة` | = |  | |
| panel.viewControls | `View controls` | `أدوات التحكم في العرض` | = |  | |
| panel.lost | `3D view stopped` | `توقف العرض ثلاثي الأبعاد` | = |  | |
| panel.faultCleared | `That fault is back to normal` | `عاد هذا العطل إلى الوضع الطبيعي` | = |  | |
| panel.unavailable | `3D view isn't available on this phone` | `العرض ثلاثي الأبعاد غير متاح على هذا الهاتف` | = |  | |
| panel.reload | `Reload 3D` | `إعادة تحميل العرض ثلاثي الأبعاد` | `إعادة تحميل العرض` | shorter for a button | |
| lang.switch | `عربي` | `EN` | = |  | |
| lang.switchLabel | `Switch language` | `تغيير اللغة` | = |  | |
| severity.critical | `Critical` | `حرج` | = |  | |
| severity.warning | `Warning` | `تحذير` | = |  | |
| fault.backToNormal | `Back to normal` | `عاد إلى الوضع الطبيعي` | = |  | |
| fault.demoPrefix | `Demo` | `تجربة` | = |  | |
| fault.lasted | `Lasted <bdi>{{duration}}</bdi>` | `استمر <bdi>{{duration}}</bdi>` | = |  | |
| fault.why | `Why?` | `لماذا؟` | = |  | |
| fault.notFound | `This alert was not found` | `لم يُعثر على هذا التنبيه` | = |  | |
| fault.details.started | `Started` | `البداية` | = |  | |
| fault.details.detectedBoard | `Detected by the board` | `اكتشفه اللوح` | `اكتشفه الجهاز` | اللوح is the panel; the board is الجهاز (glossary) | |
| fault.details.detectedServer | `Detected by the server` | `اكتشفه الخادم` | = |  | |
| fault.details.cleared | `Cleared` | `الانتهاء` | = |  | |
| fault.details.ongoing | `Ongoing` | `مستمر` | = |  | |
| fault.details.lasted | `Lasted` | `المدة` | = |  | |
| fault.details.worst | `Worst value` | `أسوأ قيمة` | = |  | |
| fault.details.worstValue | `<bdi>{{worst}}</bdi> · limit <bdi>{{limit}}</bdi>` | `<bdi>{{worst}}</bdi> · الحد <bdi>{{limit}}</bdi>` | = |  | |
| fault.details.worstNoLimit | `<bdi>{{worst}}</bdi>` | `<bdi>{{worst}}</bdi>` | = |  | |
| fault.details.alert | `Alert` | `التنبيه` | = |  | |
| fault.details.alertSent | `Sent <bdi>{{time}}</bdi>` | `أُرسل <bdi>{{time}}</bdi>` | = |  | |
| fault.details.alertNone | `Not delivered` | `لم يُرسل` | `لم يصل` | matches "Not delivered"; لم يُرسل means "not sent" | |
| actions.showOn3d | `Show on 3D panel` | `اعرض على اللوح ثلاثي الأبعاد` | = |  | |
| actions.allFaults | `All faults` | `كل الأعطال` | = |  | |
| actions.turnOnAlerts | `Turn on alerts` | `فعّل التنبيهات` | = |  | |
| actions.backToLive | `Back to live` | `العودة إلى المباشر` | = |  | |
| actions.backToHistory | `Back to history` | `العودة إلى السجل` | = |  | |
| alerts.label | `Alerts` | `التنبيهات` | = |  | |
| alerts.on | `Alerts are on` | `التنبيهات مفعّلة` | = |  | |
| alerts.installHint | `Add Solar to your Home Screen to get alerts` | `أضف Solar إلى الشاشة الرئيسية لتصلك التنبيهات` | = |  | |
| alerts.blocked | `Alerts are blocked in your phone settings` | `التنبيهات محظورة في إعدادات هاتفك` | = |  | |
| alerts.unsupported | `Alerts are not supported on this browser` | `هذا المتصفح لا يدعم التنبيهات` | = |  | |
| alerts.failed | `Could not change alerts. Try again.` | `تعذّر تغيير التنبيهات. حاول مرة أخرى.` | = |  | |
| metrics.voltage | `Voltage` | `الجهد` | = |  | |
| metrics.current | `Current` | `التيار` | = |  | |
| metrics.wattage | `Power` | `القدرة` | = |  | |
| metrics.temperature | `Temperature` | `الحرارة` | = |  | |
| metrics.light | `Light` | `الإضاءة` | = |  | |
| tile.at | `at <bdi>{{time}}</bdi>` | `عند <bdi>{{time}}</bdi>` | = |  | |
| history.showDemo | `Show demo faults` | `إظهار أعطال التجربة` | = |  | |
| history.started | `Started <bdi>{{time}}</bdi>` | `بدأ <bdi>{{time}}</bdi>` | = |  | |
| history.cleared | `cleared <bdi>{{time}}</bdi>` | `انتهى <bdi>{{time}}</bdi>` | = |  | |
| history.lasted | `lasted <bdi>{{duration}}</bdi>` | `استمر <bdi>{{duration}}</bdi>` | = |  | |
| history.ongoing | `ongoing` | `مستمر` | = |  | |
| history.today | `Today` | `اليوم` | = |  | |
| history.yesterday | `Yesterday` | `أمس` | = |  | |
| history.loadMore | `Load more` | `تحميل المزيد` | = |  | |
| history.loading | `Loading…` | `جارٍ التحميل…` | = |  | |
| history.tryAgain | `Try again` | `حاول مرة أخرى` | = |  | |
| history.error | `Couldn't load the history` | `تعذّر تحميل السجل` | = |  | |
| history.retry | `Retry` | `إعادة المحاولة` | = |  | |
| history.empty.title | `No faults yet` | `لا أعطال بعد` | `لا توجد أعطال بعد` | more natural | |
| history.empty.body | `Every fault the board reports will appear here.` | `سيظهر هنا كل عطل يبلّغ عنه اللوح.` | `سيظهر هنا كل عطل يبلّغ عنه الجهاز.` | board is الجهاز (glossary) | |
| history.emptyReal.title | `No real faults` | `لا أعطال حقيقية` | `لا توجد أعطال حقيقية` | more natural | |
| history.emptyReal.body | `Demo faults are hidden.` | `أعطال التجربة مخفية.` | = |  | |
| time.s | `{{count}} s` | `{{count}} s` | `{{count}} ث` | Arabic short units (spec 0004 fixes V, A, W, °C, % only). Your call | |
| time.min | `{{count}} min` | `{{count}} min` | `{{count}} د` | as time.s | |
| time.h | `{{count}} h` | `{{count}} h` | `{{count}} س` | as time.s | |
| time.d | `{{count}} d` | `{{count}} d` | `{{count}} ي` | as time.s; ي is the least familiar, "يوم" also works | |
| common.close | `Close` | `إغلاق` | = |  | |
| common.loading | `Connecting…` | `جارٍ الاتصال…` | = |  | |
| faults.overheat.title | `Junction box is overheating` | `ارتفاع حرارة صندوق التوصيلات` | = |  | |
| faults.overheat.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | |
| faults.overheat.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | |
| faults.overheat.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | |
| faults.overheat.cleared | `Overheating cleared` | `انتهى ارتفاع الحرارة` | `عادت الحرارة إلى طبيعتها` | reads as good news, like the other cleared titles | |
| faults.shading.title | `Panel is shaded` | `اللوح مظلل` | = |  | |
| faults.shading.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | |
| faults.shading.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | |
| faults.shading.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | |
| faults.shading.cleared | `Shading cleared` | `انتهى التظليل` | = |  | |
| faults.low_output.title | `Output is low` | `الإنتاج منخفض` | = |  | |
| faults.low_output.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | |
| faults.low_output.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | |
| faults.low_output.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | |
| faults.low_output.cleared | `Output back to normal` | `عاد الإنتاج إلى طبيعته` | = |  | |
| faults.panel_cut.title | `Wiring is cut` | `الأسلاك مقطوعة` | = |  | |
| faults.panel_cut.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | |
| faults.panel_cut.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | |
| faults.panel_cut.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | |
| faults.panel_cut.cleared | `Wiring reconnected` | `أعيد توصيل الأسلاك` | = |  | |
| faults.offline.title | `Board is offline` | `اللوحة غير متصلة` | `الجهاز غير متصل` | اللوحة and اللوح differ by one letter; الجهاز cannot be misread | |
| faults.offline.cause | `No reading for <bdi>{{trigger}}</bdi>` | `لا توجد قراءة منذ <bdi>{{trigger}}</bdi>` | = |  | |
| faults.offline.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | |
| faults.offline.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | |
| faults.offline.cleared | `Board is back online` | `عادت اللوحة إلى الاتصال` | `عاد الجهاز إلى الاتصال` | as faults.offline.title | |
| app.title (new) | `Solar Fault Monitor` | (none) | `مراقب أعطال اللوح الشمسي` | new key for the tab title (AC-5) | |
| sw.ts fallback body | `Something changed on your panel. Open the app to see it.` | (none) | `حدث تغيير في لوحك. افتح التطبيق لمعرفة التفاصيل.` | constant in sw.ts, not a locale key (AC-6) | |
