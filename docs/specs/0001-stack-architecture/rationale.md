# 0001. Stack and architecture: rationale

Decision record for [index.md](index.md). Read by humans and by `/architect` on update or supersede; `/develop` skips it.

## Context

The product is a solar panel fault monitor built for a client demo in two to three weeks by one developer. An Arduino Uno already reads temperature, voltage, light, current and a dust knob and drives an LCD and a fault LED. An ESP32 sits next to it purely for WiFi. The phone side must show live readings, a 3D panel that highlights the failed part, and real push notifications in Arabic and English. After the demo the client may keep it running, so it must be cheap and easy to hand over.

Forces that shape the choice:
- **Cost**: free tiers only. Free servers commonly sleep when idle, and some free databases pause or expire (verified: Render free web services sleep after 15 minutes with about a 1 minute cold start, and Render free Postgres expires after 30 days; Supabase free pauses projects after 7 days of low activity) (basis: landscape check, 2026-12-02).
- **Push on iPhone**: Web Push only works on iOS 16.4+ when the web app is added to the Home Screen with a standalone manifest, and subscription must follow a user tap (basis: WebKit Web Push announcement).
- **Traffic shape**: one board posting every few seconds, a handful of phones listening. Data is relational (readings, faults, subscriptions, settings) and small.
- **Delivery approach**: Tracer Bullet. The first slice must carry one overheat fault from the TMP36 to a phone notification, so every layer has to exist early and be simple.
- **Firmware reality**: the Uno must keep working (LED, LCD) even when WiFi or the server is down. The ESP32 has limited memory for TLS and libraries.

Not deciding means each slice picks its own transport, storage and push path, and the message format splits across three codebases.

## Options considered

### Option 1: One TypeScript server plus hosted Postgres plus static PWA (chosen)

A Hono server on Render free takes HTTPS posts, writes to Neon Postgres via Drizzle, streams SSE, sends VAPID Web Push, and runs the offline timer. The React PWA is a separate Render static site.

**Pros**: one process holds all backend logic; plain Postgres; no vendor for push; shared TypeScript types; the board's posts keep the free server awake.
**Cons**: free server sleeps after 15 idle minutes; single instance with state in memory; two vendors (Render, Neon).

### Option 2: Supabase as the whole backend

Supabase Postgres, Realtime for live data, Edge Functions to receive readings and send push, `pg_cron` for the offline check. Static PWA on any host.

**Pros**: nothing sleeps while active; realtime and auth come built in, useful when login arrives.
**Cons**: logic split across edge functions, database triggers and cron; Web Push libraries on the Deno edge runtime are less proven than Node's `web-push`; the free project pauses after 7 days of low use, so a board left off for a week takes the backend down.

### Option 3: Firebase (Firestore, FCM, Cloud Functions)

Firestore for data, Cloud Functions for ingest and fault logic, Firebase Cloud Messaging for push.

**Pros**: the strongest managed push story; a path to native apps later.
**Cons**: Cloud Functions require the Blaze plan (a billing card), which breaks the free only constraint; Firestore is a document store for data that is relational and time series; one vendor lock in for everything.

### Option 4: MQTT broker in the middle

The ESP32 publishes to a hosted MQTT broker; a server subscribes, stores and pushes. Same app and DB as Option 1.

**Pros**: a lightweight, always connected link, and a ready channel for sending new limits back to the board.
**Cons**: a third vendor whose free tier could not be confirmed (the official HiveMQ pricing page showed only a self hosted Lab tier and a paid Starter tier); the server must hold a broker connection, which also keeps it awake but adds failure points.

## Rationale

Option 1 fits the forces most directly. A two to three week demo by one person rewards the fewest moving parts: one server process holds ingest, storage, live fan out, push and the offline timer, which is what makes the Tracer Bullet slice (sensor to push) short to build and easy to debug on demo day (basis: monolith first for small teams). The usual weakness of free servers, sleeping, is neutralised by the traffic shape: the board posts every few seconds, so the server is awake whenever there is anything to report. The app is hosted separately as a static site so it opens instantly even when the server is cold.

Postgres is the right store because readings, faults, settings and subscriptions are relational and small (basis: a relational database as the default). Neon was picked over Supabase because a week without the board would pause a Supabase free project, and over Render Postgres because that expires in 30 days, too short for a hand over. Standard VAPID Web Push removes a vendor and is confirmed to work on iPhone once installed, which the guided install screen addresses. Option 2 is the strongest alternative and becomes attractive if login arrives (feature "Login" in Deferred); Option 4 becomes attractive only if feature 13 needs frequent server to board commands.

Fault detection stays on the Uno so the LED and LCD react instantly without WiFi, matching the scope's "Uno keeps reading sensors and driving the LCD". The server only adds what the board cannot know: that the board itself went silent.

### Decisions made during writing (pick, why, runner up)

- **Node 24 LTS**: a long term support release that Render runs; runner up Node 26 LTS.
- **`pg` driver over Neon's serverless HTTP driver**: a long running server keeps a pooled TCP connection; runner up `@neondatabase/serverless` if the server ever moves to serverless.
- **`injectManifest` over `generateSW`**: push and notification click handlers need our own service worker code; runner up `generateSW` with `importScripts`, which is harder to type.
- **ESP32 certificate bundle over `setInsecure`**: real TLS checking that survives certificate rotation; runner up `setInsecure` for the very first tracer bullet only.
- **Server receive time as the timestamp**: the Uno has no clock, and the ESP32's SNTP time (needed anyway for TLS certificate checks) can be wrong for a moment after boot; one authority avoids disagreements. Runner up: the ESP32 stamps readings with its SNTP time.
- **Cross check (2026-12-02, a second model)**: found that certificate bundle checking needs a real clock, which the first draft contradicted, plus 11 gaps in deploy config, DB pooling, push and SSE behaviour. All recommended fixes were applied with the engineer's approval. It also suggested polling instead of SSE for slice 1; SSE was kept because Hono makes it small and feature 7 needs it.
- **React Router**: few screens and widely known; runner up TanStack Router.
- **pino for logs**: structured JSON that Render's log view shows; runner up plain `console` with a JSON helper.

### Landscape check (2026-12-02)

Verified: Render free web services sleep after 15 minutes without inbound traffic, cold start about 1 minute, 750 free instance hours a month, free Postgres expires after 30 days. Supabase free pauses after 7 days of low activity. iOS Web Push needs iOS/iPadOS 16.4+, Home Screen install, a standalone manifest and a user gesture to subscribe; standard Push API (so `web-push` and FCM both work). Current npm versions: `three` 0.187.0, `vite` 8.4.1, `react` 19.3.1, `vite-plugin-pwa` 2.0.0.

Not verified (from prior knowledge, treat as possibly stale): Neon, Koyeb, Railway, Fly.io, Vercel, Cloudflare Workers and Deno Deploy free tier terms; React Three Fiber, drei and Babylon.js versions; EMQX free tier.

## References

**Project sources**:
- `docs/scope/scope.md`: feature 1 (stack and architecture), the decided hardware split, Tracer Bullet approach, deferred login

**Practices & standards**:
- Monolith first for small teams
- A relational database as the default store
- Boring technology for short deadlines
- Secrets kept out of version control

**Links** (web verified during the landscape check):
- Render free tier: https://render.com/docs/free
- Supabase free project pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- WebKit, Web Push for web apps on iOS and iPadOS: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- HiveMQ self service pricing: https://www.hivemq.com/pricing/self-service/
- npm `three` latest: https://registry.npmjs.org/three/latest
- npm `vite` latest: https://registry.npmjs.org/vite/latest
- npm `react` latest: https://registry.npmjs.org/react/latest
- npm `vite-plugin-pwa` latest: https://registry.npmjs.org/vite-plugin-pwa/latest
