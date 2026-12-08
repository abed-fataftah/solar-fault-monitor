# 0006 · Live readings on the phone · rationale

## Context

Feature 7 puts the board's live numbers on the phone and says whether the board is online. Specs 0001, 0002 and 0004 already fixed the snapshot and stream payloads, the `online` rule (a reading seen and no open `offline` fault), the badge kinds, which tile glows for which fault, and the Live screen layout. /develop built the feature before five points were decided, and recorded them as an assumption: who builds the offline timer, when a tile counts as stale, the status line text, how the badges combine, and what "Show on 3D panel" does before the 3D screen exists.

Three forces shape these rules. First, the defense: the committee will watch you unplug the board, so Offline must show quickly and reliably, and a demo fault must never look like a real one. Second, the free hosting: Neon suspends when idle and Render sleeps, so anything that polls the database every few seconds wakes paid compute for nothing, and the phone's own link to a waking server is often the thing that breaks. Third, honesty of the screen: the only real harm this screen can do is show old numbers as if they were live.

Reading the built code showed one gap the assumption never covered. If the phone's stream drops while the board keeps reporting, nothing on screen changes: the badge stays Online and the tiles look fresh until the stream returns. A silent mobile drop (no TCP close) can last minutes, and the 20 s heartbeat is an SSE comment, which the browser's EventSource never exposes to code, so the app cannot notice it.

## Options considered

### Offline timer owner

**Feature 7 keeps it** (chosen). Pros: built and tested; AC-3 cannot pass without it; the badge means something from day one. Cons: feature 9's scope text is now wrong and needs a /scope edit.

**Move it to feature 9**. Pros: all fault rules live in one feature. Cons: the Offline badge in feature 7 could never turn on, so AC-3 would be untestable until slice 4; built code would sit dormant.

### When tiles go stale

**Only on board Offline (and phone Reconnecting)** (chosen). Pros: one rule, the badge and the tiles always agree. Cons: up to 35 s of old numbers shown as normal before Offline.

**Also by reading age on the phone**. Pros: greys out sooner. Cons: the badge says Online while tiles are grey, two clocks deciding one fact, and the phone clock's skew leaks into it.

### Phone's own stream drop

**Error event plus a 45 s watchdog on a named `ping` event** (chosen). Pros: catches clean and silent drops; never shows frozen numbers as live. Cons: changes spec 0001's heartbeat from a comment to an event; one more timer in the hook.

**Error event only**. Pros: no server change. Cons: silent mobile drops go unnoticed for minutes, which is exactly the case that happens on a phone.

**Leave as built**. Pros: no work. Cons: old numbers look live, the one failure this screen must not have.

### Smaller rules

- **Offline time**: 30 s (chosen) over 15 s (WiFi or TLS hiccups on the ESP32 would cause false Offline pushes) and 60 s (too slow to show at the defense).
- **Stale vs glow**: stale wins (chosen) over a grey tile with a fault edge (mixes two states, needs a new design system variant). The fault card still shows.
- **Status line**: Offline first (chosen) over counting Offline as one more problem (hides the most important fact).
- **Problems text**: label form "{{number}} problems" (chosen) over i18next plural keys (more natural Arabic, more keys). It only shows from 2 up, so the label reads correctly in both languages.
- **Extra badge**: one, Demo over Night (chosen) over showing both (crowds a phone header, wraps in Arabic) or Night over Demo (a demo fault could pass as real).
- **Reconnecting text**: a new key (chosen) over reusing "Connecting…" (cannot tell a dropped link from a fresh start).
- **3D button**: hidden until feature 8 (chosen) over shown disabled (looks broken in the defense).
- **Offline seconds clock**: phone clock (chosen) over a server time offset in the snapshot (a shared schema change for an error phones rarely have).

## Rationale

The assumption mostly holds, and the reason is that each rule has one source of truth. The server alone decides Offline, under the same lock as a reading, so the badge, the stale tiles and the push all flip at the same moment. Making tiles age out on the phone would add a second clock that can disagree with the badge, which is worse for the committee than 30 s of unchanged numbers. Keeping the timer in memory until the board looks silent is what lets Neon suspend on the free plan; a naive 5 s database poll would keep compute awake around the clock.

The phone drop is the one real gap, and it targets the screen's only real harm: old numbers presented as live. Mobile networks drop silently, and Render's free service sleeps, so this is the common case, not a corner. The error event alone misses silent drops. A watchdog needs something it can see, and an SSE comment is invisible to EventSource, so the heartbeat becomes a named `ping`. A ping goes out whenever the stream has been quiet for 20 s, so a live link is never silent longer than that, and 45 s of silence (two missed pings plus margin) is a reliable signal without false alarms. Reconnecting wins over Offline because, while the link is down, the phone does not know the board's state, and an Offline count that keeps ticking from stale data would be a guess.

The smaller picks follow the defense and the free tier: 30 s rides out ESP32 WiFi and TLS hiccups but still shows within about 35 s; Demo beats Night so a staged fault is always labelled; the label form for "N problems" is correct Arabic for every number without plural bookkeeping.
