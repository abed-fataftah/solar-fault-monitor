# 0010. Fault history log: rationale

## Context

Feature 11 in the scope asks for a list of past faults with type, cause, start and clear times, newest first, where tapping one shows its details. Spec 0002 already fixed the data side: the `faults` table keeps one row per occurrence with every timestamp, and `GET /api/faults` (cursor paging, newest first, optional `demo` filter) and `GET /api/faults/:id` have fixed payloads. The `/faults/:id` page exists (spec 0005), and the History tab exists in the tab bar (spec 0004) with no route behind it. What no spec covered was the screen itself, so `/develop` stopped at its gate rather than invent it.

The forces are specific to this project. It is a solo graduation project with a 2 to 3 week build, so reuse matters more than polish. The screen is a phone first PWA, often shown on a projector during the defense, where the history has to read clearly at a glance and visibly follow the board as faults happen. Demo faults (spec 0009) are labelled tests that the evaluation leaves out, so the committee needs to see both a full history and a real only one. The server runs on Render's free tier and can take up to about a minute to wake, which shapes every first load. The app is Arabic and English, so every string and layout must work right to left.

Without this decision, the build would invent the row look, grouping, paging behaviour, demo handling and live behaviour on the fly, and the open verify step in spec 0009 (`?demo=false`) would stay unchecked.

## Options considered

### Row: reuse `FaultCard` as is

Each history item is the existing card, panel thumbnail included, without buttons.

**Pros**: no new UI component; visual consistency with Live for free.

**Cons**: about four fit on a phone screen; it shows one time, not the start and clear pair the scope asks for; the thumbnail repeats the same picture down the list.

### Row: a new compact `HistoryRow` (chosen)

A slim row with icon, title and one meta line (started, cleared, lasted), using the card's tone colours.

**Pros**: many faults per screen; shows exactly the scope's times; still reads as the same design family.

**Cons**: one more component to build, test and show on `/ui`.

### Paging: infinite scroll

**Pros**: smooth on a phone.

**Cons**: harder for screen readers and keyboard users, harder to prove in `/check verify`, and an error has no natural place to show.

### Paging: "Load more" button (chosen)

**Pros**: predictable, accessible, trivial to test; a failed page shows right on the button.

**Cons**: one extra tap per 30 faults.

### Freshness: refetch on open and focus only

**Pros**: History stays out of the stream code.

**Cons**: the list goes stale while you watch it during the demo, the opposite of what the defense needs.

### Freshness: live from the stream, patching the cache in place

A pure merge function replaces or prepends rows in the cached pages from each `fault` event.

**Pros**: a row appears instantly, with no request.

**Cons**: more code inside `useLive`; it must handle the paged cache shape, empty lists, missed events and duplicates, each a place for a subtle bug.

### Freshness: live from the stream, refetch on each event (chosen)

Each `fault` event invalidates the History query, which refetches its loaded pages while the old rows stay on screen.

**Pros**: no merge logic; the server stays the only source of truth; reuses the stream and its reconnect refetch from spec 0006.

**Cons**: a few small requests per fault, and a new row shows one round trip late.

## Rationale

The compact row wins because the scope's core values are the start and clear times, and the existing card can't show both without becoming taller still. Keeping `faultTone` and the dashed demo border means History reads as the same system as the alert card, which is what design.md asks for, while fitting a useful amount of history on a phone or projector.

"Load more" and day headers are the boring, verifiable choices. Cursor paging by `id` (already fixed in spec 0002) never skips or repeats a row when new faults arrive, and a button gives a failed page an obvious place to say so, which matters on a free server that sleeps. Day headers make the projected list easy to scan, and grouping by the phone's local day of `openedAt` keeps every time on screen in one clock, the same one the card and push use.

Live updates are the deciding point for the defense: when you press the demo button, the committee should see the row appear and then turn calm. The stream and its reconnect refetch already exist, so refetching History on each `fault` event is one line in `useLive`. The cross check showed that patching the paged cache in place would bring several edge cases (the paged shape, empty lists, missed events), and the instant row is not worth that on a solo 2 to 3 week build; a refetch shows the row well under a second later once the server is awake. The demo switch is remembered on the phone so you can set it once before the defense, and it is a switch (not three chips) because spec 0002's API only needs `demo=false` or nothing for the two views that matter. `openedAt` is the "started" time so History agrees with the card and push; `detectedAt` still shows on the detail page, so the board to server gap stays visible for the evaluation.

Calls made in writing (not asked):
- **Live update by refetch**: chosen with you after the cross check. Runner up: the in place merge described above.
- **Back to history with `navigate(-1)`**: brings back the cached pages and the scroll position. Runner up: a link to `/history` (adds a history entry and loses the scroll).
- **Cleared demo rows keep the dashed border**: spec 0009's follow-up asks for it; the card drops it when cleared, but a history list needs the demo marker to last. Runner up: follow the card exactly.
- **Duration day unit in the shared helper**: one function for card, push and History. Runner up: a History only formatter (would let the card and History disagree).
- **Back button chosen from router state**: no new route or query param. Runner up: always `navigate(-1)` (breaks when the fault page was opened from a push).
- **422 code `invalid_body`**: matches the `:id` route's existing shape. Runner up: a new `invalid_query` code (changes the shared `ApiError` union for no caller benefit).
- **Worst value hidden for demo and offline**: demo values aren't evidence (spec 0002), and offline's value is seconds of silence, already shown as the duration.
