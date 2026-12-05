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
| app.name | `Solar` | `Solar` | = |  | ok |
| status.online | `Online` | `متصل` | = |  | ok |
| status.connecting | `Connecting…` | `جارٍ الاتصال…` | = |  | ok |
| status.reconnecting | `Reconnecting…` | `جارٍ إعادة الاتصال…` | = |  | ok |
| status.offline | `Offline · <bdi>{{seconds}} s</bdi>` | `غير متصل · <bdi>{{seconds}} s</bdi>` | `غير متصل · <bdi>{{seconds}} ث</bdi>` | Arabic unit ث (seconds), see time.s | ok |
| status.night | `Night` | `ليل` | = |  | ok |
| status.demo | `Demo` | `تجربة` | = |  | ok |
| live.allNormal | `All normal` | `كل شيء طبيعي` | = |  | ok |
| live.waiting | `Waiting for the first reading` | `بانتظار أول قراءة` | = |  | ok |
| live.faults | `{{number}} problems` | `عدد المشاكل: {{number}}` | `عدد الأعطال: {{number}}` | glossary: fault is عطل, not مشكلة. English "1 problems" is wrong for one fault; suggest en "Faults: {{number}}" | ok, English becomes `Faults: {{number}}` |
| tabs.live | `Live` | `مباشر` | = |  | ok |
| tabs.panel | `3D panel` | `اللوح` | = |  | ok |
| tabs.history | `History` | `السجل` | = |  | ok |
| panel.sceneLabel | `3D model of the solar panel` | `نموذج ثلاثي الأبعاد للوح الشمسي` | = |  | ok |
| panel.rotateLeft | `Rotate left` | `تدوير لليسار` | = |  | ok |
| panel.rotateRight | `Rotate right` | `تدوير لليمين` | = |  | ok |
| panel.resetView | `Reset view` | `إعادة ضبط العرض` | = |  | ok |
| panel.openFaults | `Open faults` | `الأعطال المفتوحة` | = |  | ok |
| panel.viewControls | `View controls` | `أدوات التحكم في العرض` | = |  | ok |
| panel.lost | `3D view stopped` | `توقف العرض ثلاثي الأبعاد` | = |  | ok |
| panel.faultCleared | `That fault is back to normal` | `عاد هذا العطل إلى الوضع الطبيعي` | = |  | ok |
| panel.unavailable | `3D view isn't available on this phone` | `العرض ثلاثي الأبعاد غير متاح على هذا الهاتف` | = |  | ok |
| panel.reload | `Reload 3D` | `إعادة تحميل العرض ثلاثي الأبعاد` | `إعادة تحميل العرض` | shorter for a button | ok |
| lang.switch | `عربي` | `EN` | = |  | ok |
| lang.switchLabel | `Switch language` | `تغيير اللغة` | = |  | ok |
| severity.critical | `Critical` | `حرج` | = |  | ok |
| severity.warning | `Warning` | `تحذير` | = |  | ok |
| fault.backToNormal | `Back to normal` | `عاد إلى الوضع الطبيعي` | = |  | ok |
| fault.demoPrefix | `Demo` | `تجربة` | = |  | ok |
| fault.lasted | `Lasted <bdi>{{duration}}</bdi>` | `استمر <bdi>{{duration}}</bdi>` | = |  | ok |
| fault.why | `Why?` | `لماذا؟` | = |  | ok |
| fault.notFound | `This alert was not found` | `لم يُعثر على هذا التنبيه` | = |  | ok |
| fault.details.started | `Started` | `البداية` | = |  | ok |
| fault.details.detectedBoard | `Detected by the board` | `اكتشفه اللوح` | `اكتشفه الجهاز` | اللوح is the panel; the board is الجهاز (glossary) | ok |
| fault.details.detectedServer | `Detected by the server` | `اكتشفه الخادم` | = |  | ok |
| fault.details.cleared | `Cleared` | `الانتهاء` | = |  | ok |
| fault.details.ongoing | `Ongoing` | `مستمر` | = |  | ok |
| fault.details.lasted | `Lasted` | `المدة` | = |  | ok |
| fault.details.worst | `Worst value` | `أسوأ قيمة` | = |  | ok |
| fault.details.worstValue | `<bdi>{{worst}}</bdi> · limit <bdi>{{limit}}</bdi>` | `<bdi>{{worst}}</bdi> · الحد <bdi>{{limit}}</bdi>` | = |  | ok |
| fault.details.worstNoLimit | `<bdi>{{worst}}</bdi>` | `<bdi>{{worst}}</bdi>` | = |  | ok |
| fault.details.alert | `Alert` | `التنبيه` | = |  | ok |
| fault.details.alertSent | `Sent <bdi>{{time}}</bdi>` | `أُرسل <bdi>{{time}}</bdi>` | = |  | ok |
| fault.details.alertNone | `Not delivered` | `لم يُرسل` | `لم يصل` | matches "Not delivered"; لم يُرسل means "not sent" | ok |
| actions.showOn3d | `Show on 3D panel` | `اعرض على اللوح ثلاثي الأبعاد` | = |  | ok |
| actions.allFaults | `All faults` | `كل الأعطال` | = |  | ok |
| actions.turnOnAlerts | `Turn on alerts` | `فعّل التنبيهات` | = |  | ok |
| actions.backToLive | `Back to live` | `العودة إلى المباشر` | = |  | ok |
| actions.backToHistory | `Back to history` | `العودة إلى السجل` | = |  | ok |
| alerts.label | `Alerts` | `التنبيهات` | = |  | ok |
| alerts.on | `Alerts are on` | `التنبيهات مفعّلة` | = |  | ok |
| alerts.installHint | `Add Solar to your Home Screen to get alerts` | `أضف Solar إلى الشاشة الرئيسية لتصلك التنبيهات` | = |  | ok |
| alerts.blocked | `Alerts are blocked in your phone settings` | `التنبيهات محظورة في إعدادات هاتفك` | = |  | ok |
| alerts.unsupported | `Alerts are not supported on this browser` | `هذا المتصفح لا يدعم التنبيهات` | = |  | ok |
| alerts.failed | `Could not change alerts. Try again.` | `تعذّر تغيير التنبيهات. حاول مرة أخرى.` | = |  | ok |
| metrics.voltage | `Voltage` | `الجهد` | = |  | ok |
| metrics.current | `Current` | `التيار` | = |  | ok |
| metrics.wattage | `Power` | `القدرة` | = |  | ok |
| metrics.temperature | `Temperature` | `الحرارة` | = |  | ok |
| metrics.light | `Light` | `الإضاءة` | = |  | ok |
| tile.at | `at <bdi>{{time}}</bdi>` | `عند <bdi>{{time}}</bdi>` | = |  | ok |
| history.showDemo | `Show demo faults` | `إظهار أعطال التجربة` | = |  | ok |
| history.started | `Started <bdi>{{time}}</bdi>` | `بدأ <bdi>{{time}}</bdi>` | = |  | ok |
| history.cleared | `cleared <bdi>{{time}}</bdi>` | `انتهى <bdi>{{time}}</bdi>` | = |  | ok |
| history.lasted | `lasted <bdi>{{duration}}</bdi>` | `استمر <bdi>{{duration}}</bdi>` | = |  | ok |
| history.ongoing | `ongoing` | `مستمر` | = |  | ok |
| history.today | `Today` | `اليوم` | = |  | ok |
| history.yesterday | `Yesterday` | `أمس` | = |  | ok |
| history.loadMore | `Load more` | `تحميل المزيد` | = |  | ok |
| history.loading | `Loading…` | `جارٍ التحميل…` | = |  | ok |
| history.tryAgain | `Try again` | `حاول مرة أخرى` | = |  | ok |
| history.error | `Couldn't load the history` | `تعذّر تحميل السجل` | = |  | ok |
| history.retry | `Retry` | `إعادة المحاولة` | = |  | ok |
| history.empty.title | `No faults yet` | `لا أعطال بعد` | `لا توجد أعطال بعد` | more natural | ok |
| history.empty.body | `Every fault the board reports will appear here.` | `سيظهر هنا كل عطل يبلّغ عنه اللوح.` | `سيظهر هنا كل عطل يبلّغ عنه الجهاز.` | board is الجهاز (glossary) | ok |
| history.emptyReal.title | `No real faults` | `لا أعطال حقيقية` | `لا توجد أعطال حقيقية` | more natural | ok |
| history.emptyReal.body | `Demo faults are hidden.` | `أعطال التجربة مخفية.` | = |  | ok |
| time.s | `{{count}} s` | `{{count}} s` | `{{count}} ث` | Arabic short units (spec 0004 fixes V, A, W, °C, % only). Your call | ok |
| time.min | `{{count}} min` | `{{count}} min` | `{{count}} د` | as time.s | ok |
| time.h | `{{count}} h` | `{{count}} h` | `{{count}} س` | as time.s | ok |
| time.d | `{{count}} d` | `{{count}} d` | `{{count}} ي` | as time.s; ي is the least familiar, "يوم" also works | `{{count}} يوم` |
| common.close | `Close` | `إغلاق` | = |  | ok |
| common.loading | `Connecting…` | `جارٍ الاتصال…` | = |  | ok |
| faults.overheat.title | `Junction box is overheating` | `ارتفاع حرارة صندوق التوصيلات` | = |  | ok |
| faults.overheat.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | ok |
| faults.overheat.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | ok |
| faults.overheat.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | ok |
| faults.overheat.cleared | `Overheating cleared` | `انتهى ارتفاع الحرارة` | `عادت الحرارة إلى طبيعتها` | reads as good news, like the other cleared titles | ok |
| faults.shading.title | `Panel is shaded` | `اللوح مظلل` | = |  | ok |
| faults.shading.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | ok |
| faults.shading.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | ok |
| faults.shading.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | ok |
| faults.shading.cleared | `Shading cleared` | `انتهى التظليل` | = |  | ok |
| faults.low_output.title | `Output is low` | `الإنتاج منخفض` | = |  | ok |
| faults.low_output.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | ok |
| faults.low_output.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | ok |
| faults.low_output.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | ok |
| faults.low_output.cleared | `Output back to normal` | `عاد الإنتاج إلى طبيعته` | = |  | ok |
| faults.panel_cut.title | `Wiring is cut` | `الأسلاك مقطوعة` | = |  | ok |
| faults.panel_cut.cause | `<bdi>{{trigger}}</bdi>, limit <bdi>{{limit}}</bdi>` | `<bdi>{{trigger}}</bdi>، والحد <bdi>{{limit}}</bdi>` | = |  | ok |
| faults.panel_cut.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | ok |
| faults.panel_cut.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | ok |
| faults.panel_cut.cleared | `Wiring reconnected` | `أعيد توصيل الأسلاك` | = |  | ok |
| faults.offline.title | `Board is offline` | `اللوحة غير متصلة` | `الجهاز غير متصل` | اللوحة and اللوح differ by one letter; الجهاز cannot be misread | ok |
| faults.offline.cause | `No reading for <bdi>{{trigger}}</bdi>` | `لا توجد قراءة منذ <bdi>{{trigger}}</bdi>` | = |  | ok |
| faults.offline.causeNoLimit | `<bdi>{{trigger}}</bdi>` | `<bdi>{{trigger}}</bdi>` | = |  | ok |
| faults.offline.causeDemo | `Started from the demo button` | `بدأ من زر التجربة` | = |  | ok |
| faults.offline.cleared | `Board is back online` | `عادت اللوحة إلى الاتصال` | `عاد الجهاز إلى الاتصال` | as faults.offline.title | ok |
| app.title (new) | `Solar Fault Monitor` | (none) | `مراقب أعطال اللوح الشمسي` | new key for the tab title (AC-5) | ok |
| sw.ts fallback body | `Something changed on your panel. Open the app to see it.` | (none) | `حدث تغيير في لوحك. افتح التطبيق لمعرفة التفاصيل.` | constant in sw.ts, not a locale key (AC-6) | ok |

## Arabic review table, second batch (features 13 and 14)

The keys the reading charts (spec 0013) and adjustable limits (spec 0014) added after the first review, reviewed the same way on 2026-12-05 and applied to `ar.json`. Same style and glossary as above.

| Key | English | Draft Arabic | Suggested | Note | Your call |
|---|---|---|---|---|---|
| tabs.charts | `Charts` | `الرسوم` | = | الرسوم can also mean fees; kept, the short word fits the tab bar | ok |
| actions.backToCharts | `Back to charts` | `العودة إلى الرسوم` | = |  | ok |
| charts.range | `Time range` | `المدة الزمنية` | = |  | ok |
| charts.ranges.1h | `1 h` | `1 س` | = |  | ok |
| charts.ranges.6h | `6 h` | `6 س` | = |  | ok |
| charts.ranges.24h | `24 h` | `24 س` | = |  | ok |
| charts.ranges.7d | `7 d` | `7 أيام` | = |  | ok |
| charts.rangeLong.1h | `last 1 hour` | `آخر ساعة` | = |  | ok |
| charts.rangeLong.6h | `last 6 hours` | `آخر 6 ساعات` | = |  | ok |
| charts.rangeLong.24h | `last 24 hours` | `آخر 24 ساعة` | = |  | ok |
| charts.rangeLong.7d | `last 7 days` | `آخر 7 أيام` | = |  | ok |
| charts.updated | `Updated <bdi>{{time}}</bdi>` | `آخر تحديث <bdi>{{time}}</bdi>` | = |  | ok |
| charts.loading | `Loading the charts…` | `جارٍ تحميل الرسوم…` | = |  | ok |
| charts.empty | `No readings in this range yet` | `لا توجد قراءات في هذه المدة بعد` | = |  | ok |
| charts.error | `Couldn't load the charts` | `تعذّر تحميل الرسوم` | = |  | ok |
| charts.retry | `Retry` | `إعادة المحاولة` | = |  | ok |
| charts.truncated | `Showing the latest 200 faults` | `تُعرض آخر 200 عطل` | = |  | ok |
| charts.night | `Night` | `ليل` | = |  | ok |
| charts.limit | `Limit {{value}}` | `الحد {{value}}` | = |  | ok |
| charts.groupLabel | `Charts. Use the left and right arrow keys to read values.` | `الرسوم. استخدم مفتاحي السهم الأيمن والأيسر لقراءة القيم.` | `الرسوم. استخدم مفتاحي السهمين الأيمن والأيسر لقراءة القيم.` | dual: two arrow keys | ok |
| charts.summary | `{{metric}}, {{range}}, {{lo}} to {{hi}}` | `{{metric}}، {{range}}، من {{lo}} إلى {{hi}}` | = |  | ok |
| charts.summaryEmpty | `{{metric}}, {{range}}, no readings` | `{{metric}}، {{range}}، لا توجد قراءات` | = |  | ok |
| charts.bandOngoing | `started {{started}}, ongoing` | `بدأ {{started}}، مستمر` | `بدأ {{started}}، ولا يزال مستمرًا` | reads as a sentence | ok |
| charts.bandCleared | `started {{started}}, cleared {{cleared}}` | `بدأ {{started}}، انتهى {{cleared}}` | = |  | ok |
| charts.readoutValue | `<bdi>{{avg}}</bdi> (<bdi>{{min}}</bdi> to <bdi>{{max}}</bdi>)` | `<bdi>{{avg}}</bdi> (من <bdi>{{min}}</bdi> إلى <bdi>{{max}}</bdi>)` | = |  | ok |
| limits.open | `Fault limits` | `حدود الأعطال` | = |  | ok |
| limits.title | `Fault limits` | `حدود الأعطال` | = |  | ok |
| limits.intro | `The board checks every reading against these limits. A change reaches it with its next reading, and the board confirms it here.` | `تفحص اللوحة كل قراءة مقابل هذه الحدود. يصلها أي تغيير مع قراءتها التالية، وتؤكده اللوحة هنا.` | `يفحص الجهاز كل قراءة مقابل هذه الحدود. يصله أي تغيير مع قراءته التالية، ويؤكده هنا.` | glossary: board is الجهاز (masculine verbs follow) | ok |
| limits.back | `Back` | `رجوع` | = |  | ok |
| limits.boardOwn | `Using the board's own limits. Nothing has been set from the app yet.` | `تُستخدم حدود اللوحة الخاصة. لم يُضبط شيء من التطبيق بعد.` | `تُستخدم حدود الجهاز الخاصة. لم يُضبط شيء من التطبيق بعد.` | glossary: board is الجهاز | ok |
| limits.boardSection | `Board limits` | `حدود اللوحة` | `حدود الجهاز` | glossary: board is الجهاز | ok |
| limits.boardSectionHint | `The Uno decides these faults itself, so the LED, LCD and buzzer keep working without WiFi.` | `يقرر Uno هذه الأعطال بنفسه، فيبقى المصباح والشاشة والجرس تعمل دون WiFi.` | `يحدد Uno هذه الأعطال بنفسه، فيستمر عمل المصباح والشاشة والجرس دون WiFi.` | verb agreement | ok |
| limits.serverSection | `Offline alert` | `تنبيه الانقطاع` | = |  | ok |
| limits.serverSectionHint | `The server opens an offline fault when no reading arrives for this long.` | `يفتح الخادم عطل انقطاع عندما لا تصل أي قراءة طوال هذه المدة.` | = |  | ok |
| limits.fields.ot | `Overheat` | `ارتفاع الحرارة` | = |  | ok |
| limits.fields.lo | `Low output` | `انخفاض الإنتاج` | = |  | ok |
| limits.fields.sh | `Shading` | `التظليل` | = |  | ok |
| limits.fields.offlineAfterS | `Offline time` | `مدة الانقطاع` | = |  | ok |
| limits.units.ot | `°C` | `°C` | = |  | ok |
| limits.units.lo | `W` | `W` | = |  | ok |
| limits.units.sh | `%` | `%` | = |  | ok |
| limits.units.offlineAfterS | `s` | `ث` | = |  | ok |
| limits.range | `<bdi>{{min}}</bdi> to <bdi>{{max}} {{unit}}</bdi>` | `من <bdi>{{min}}</bdi> إلى <bdi>{{max}} {{unit}}</bdi>` | = |  | ok |
| limits.clears.ot | `Clears below <bdi>{{value}} {{unit}}</bdi>` | `يزول تحت <bdi>{{value}} {{unit}}</bdi>` | `يزول العطل تحت <bdi>{{value}} {{unit}}</bdi>` | says what clears | ok |
| limits.clears.lo | `Clears above <bdi>{{value}} {{unit}}</bdi>` | `يزول فوق <bdi>{{value}} {{unit}}</bdi>` | `يزول العطل فوق <bdi>{{value}} {{unit}}</bdi>` | says what clears | ok |
| limits.clears.sh | `Clears above <bdi>{{value}} {{unit}}</bdi>` | `يزول فوق <bdi>{{value}} {{unit}}</bdi>` | `يزول العطل فوق <bdi>{{value}} {{unit}}</bdi>` | says what clears | ok |
| limits.clearsUnknown | `Clear point shows once the value is valid` | `تظهر نقطة الزوال عندما تكون القيمة صحيحة` | `يظهر حد الزوال عندما تكون القيمة صحيحة` | wording | ok |
| limits.decrease | `Lower {{field}}` | `خفض {{field}}` | = |  | ok |
| limits.increase | `Raise {{field}}` | `رفع {{field}}` | = |  | ok |
| limits.status.applied | `Applied` | `مُطبّق` | = |  | ok |
| limits.status.waiting | `Waiting for the board` | `بانتظار اللوحة` | `بانتظار الجهاز` | glossary: board is الجهاز | ok |
| limits.status.offline | `Will apply when the board reconnects` | `سيُطبّق عند عودة اتصال اللوحة` | `سيُطبّق عند عودة اتصال الجهاز` | glossary: board is الجهاز | ok |
| limits.status.not_taken | `Not taken yet` | `لم يُطبّق بعد` | = |  | ok |
| limits.notTakenHint | `The board hasn't taken this yet. Check the ESP32 to Uno wire (pin 9).` | `لم تأخذ اللوحة هذه القيمة بعد. افحص سلك ESP32 إلى Uno (المنفذ 9).` | `لم يأخذ الجهاز هذه القيمة بعد. افحص سلك ESP32 إلى Uno (المنفذ 9).` | glossary: board is الجهاز | ok |
| limits.announce | `{{field}}: {{status}}` | `{{field}}: {{status}}` | = |  | ok |
| limits.errors.required | `Enter a value` | `أدخل قيمة` | = |  | ok |
| limits.errors.notNumber | `Enter a number` | `أدخل رقمًا` | = |  | ok |
| limits.errors.range | `Use a value from {{min}} to {{max}}` | `استخدم قيمة من {{min}} إلى {{max}}` | = |  | ok |
| limits.errors.step | `Use steps of {{step}}` | `استخدم خطوات قدرها {{step}}` | = |  | ok |
| limits.errors.server | `The server didn't accept this value` | `لم يقبل الخادم هذه القيمة` | = |  | ok |
| limits.save | `Save` | `حفظ` | = |  | ok |
| limits.saving | `Saving…` | `جارٍ الحفظ…` | = |  | ok |
| limits.saved | `Limits saved` | `حُفظت الحدود` | = |  | ok |
| limits.saveFailed | `Couldn't save. Try again.` | `تعذّر الحفظ. حاول مرة أخرى.` | = |  | ok |
| limits.defaults | `Use board defaults` | `استخدام قيم اللوحة الافتراضية` | `استخدام قيم الجهاز الافتراضية` | glossary: board is الجهاز | ok |
| limits.key.label | `Admin key` | `مفتاح المسؤول` | = |  | ok |
| limits.key.hint | `Needed once on this phone to change limits. You'll find it in the Render dashboard.` | `يُطلب مرة واحدة على هذا الهاتف لتغيير الحدود. تجده في لوحة تحكم Render.` | = |  | ok |
| limits.key.continue | `Continue` | `متابعة` | = |  | ok |
| limits.key.cancel | `Cancel` | `إلغاء` | = |  | ok |
| limits.key.wrong | `Wrong admin key` | `مفتاح المسؤول غير صحيح` | = |  | ok |
| limits.key.required | `Enter the admin key` | `أدخل مفتاح المسؤول` | = |  | ok |
| limits.key.forget | `Forget key` | `نسيان المفتاح` | `حذف المفتاح` | نسيان reads as forgetting by accident | ok |
| limits.key.forgotten | `Admin key forgotten` | `نُسي مفتاح المسؤول` | `حُذف مفتاح المسؤول من هذا الهاتف` | as limits.key.forget | ok |
| limits.loading | `Loading the limits…` | `جارٍ تحميل الحدود…` | = |  | ok |
| limits.error | `Couldn't load the limits` | `تعذّر تحميل الحدود` | = |  | ok |
| limits.retry | `Retry` | `إعادة المحاولة` | = |  | ok |
