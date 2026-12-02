# 0002. Data model and message format: rationale

Decision record for [index.md](index.md). `/develop` builds from the index; this file explains why.

## Context

One solar panel board (an Arduino Uno with five analog sensors, a fault LED and a 16x2 LCD) talks to an ESP32 over a 5V to 3.3V serial line at 9600 baud. The ESP32 posts over HTTPS to one Hono server on Render's free tier, which stores data in Neon Postgres (free tier), streams it to a PWA, and sends Web Push. Spec 0001 already fixes the transport (HTTPS POST of JSON, SSE, Web Push), that the server stamps all times in UTC, that the Uno decides board faults and the server owns "board offline", and that push is sent only when a fault starts or clears.

What is not yet fixed is the contract every part codes against: what one reading contains, how faults are carried and saved, and what the app receives. The forces are tight. The Uno has 2 KB of RAM and no clock. The serial link is slow and electrically noisy (it is level shifted on a breadboard). The ESP32 should stay a dumb relay. The free database has limited storage. The project is solo, two to three weeks long, and is judged by a committee that will look for evidence: correct detection, false alarm counts, and time from sensor change to the phone.

The scope sets the bar: "every later slice (history, charts, limits) fits without changing the format, and one message carries all readings plus the current fault state." If this isn't decided, the Uno, ESP32, server and app each invent their own field names. Feature 5 (the link) and feature 6 (the first thread) would then stall on the same questions, and the evaluation would have no timestamps to measure from.

## Options considered

### Option 1: Checksummed CSV on serial, versioned JSON over HTTPS, fault occurrences as rows

The Uno prints a compact CSV line with a type prefix, version and XOR checksum. The ESP32 validates it and copies the fields into a versioned JSON body, carrying faults as a bitmask plus ages so it never needs fault names. The server stores each reading as a row and each fault occurrence as a row with open and clear times.

**Pros**:
- Fits the Uno with no library, and is readable in the serial monitor.
- Corrupt lines are dropped at the ESP32 instead of becoming false faults.
- The fault list lives in two places only (shared TS, the Uno header).
- Fault rows make history, durations and the evaluation simple queries.

**Cons**:
- Two formats (CSV and JSON) to document and keep aligned.
- A bitmask is less readable in server logs than named faults.
- A new fault type needs a version bump.

### Option 2: JSON end to end

The Uno builds the JSON body with ArduinoJson and the ESP32 forwards it unchanged.

**Pros**:
- One format everywhere, and the ESP32 is the simplest possible relay.
- Readable everywhere without decoding.

**Cons**:
- ArduinoJson plus string building eats a large share of the Uno's 2 KB RAM and flash, which is already used by the LCD library.
- About twice as long on a 9600 baud line.
- No integrity check, unless one is added by hand anyway.

### Option 3: Binary frame on serial, JSON over HTTPS

The Uno sends a packed struct with a CRC16. The ESP32 unpacks it into JSON.

**Pros**:
- Smallest and fastest serial traffic, with the strongest integrity check.

**Cons**:
- Unreadable in the serial monitor, which makes debugging and demo day troubleshooting harder.
- Struct packing and endianness differ between the AVR and the ESP32, a classic source of bugs.
- Harder to explain in the report.

### Option 4: Store fault state on each reading only, no fault table

Keep the `fault_mask` on every reading and work out fault occurrences with queries (window functions over consecutive readings).

**Pros**:
- One less table, and no transition writes.

**Cons**:
- Occurrences disappear when readings are pruned.
- Offline faults (which have no reading) can't be represented.
- The push timestamp and worst value have no home, and every history view needs a heavy query.

## Rationale

Option 1 matches each part to what it does best. The Uno is the most constrained part and the slowest link, so it gets the cheapest format that is still readable and checkable. The ESP32 should be a dumb relay, so it copies numbers and never learns fault names: a new fault type changes the Uno and the server, never the ESP32. The server and app work in TypeScript, so they get JSON validated by one Zod schema. Option 2's single format is attractive, but on the Uno it costs exactly the RAM and line time we can't spare, and it still lacks a checksum. Option 3 optimizes something we don't need (bandwidth) at the cost of what we do need (being able to debug it on demo day).

Fault occurrences as rows (versus Option 4) follow from the evaluation. The committee will ask how fast and how reliably each fault was caught, and a row with `detected_at`, `opened_at` and `push_sent_at` answers that with two subtractions. The board has no clock, so it sends each fault's age instead, and the server turns that into an absolute time. The ESP32 adds its own holding time, so the serial and queue delay is not hidden. To be honest about its limits, this measures the time inside the board, not the HTTP trip or the moment the phone shows the alert. Those need a trial log and a phone side timestamp, which feature 15 decides. Offline faults, the worst value and the push time need somewhere to live, and a reading can't hold them.

The smaller calls, each with its runner up:

- **A set of faults, not one at a time**: overheat and shading really do happen together, and hiding one would skew the evaluation. Runner up: a priority pick on the Uno.
- **Night is the `dark` flag, not a fault**: a shading push every sunset would be noise and a false alarm in the results. Runner up: night as shading, as the scope's first wording had it.
- **Cadence of 1 s serial, 5 s post, and an immediate post on change**: alert latency is set by the immediate post, not the interval, so 5 s keeps storage at about 17k rows a day without slowing alerts. Runner up: 2 s posts.
- **Real units plus raw counts**: real units match the LCD and the fault logic; raw counts let you recalibrate afterwards and show the conversion in the report. Runner up: real units only.
- **Limits from a config line, not constants on the server**: a copy in TypeScript would quietly drift from the Uno. Sending the limits once a minute keeps the cause text truthful and gives feature 13 a path. Runner up: limits inside every reading line.
- **`key=value` config line**: rare and extensible, unlike the hot reading line, which uses fixed positions for brevity. Runner up: fixed positions.
- **`sessionId` regenerated on ESP32 boot and on an Uno restart**: the Uno's `seq` restarts at 1 when the Uno resets, so a session id made only at ESP32 boot would collide. Regenerating when `seq` goes down fixes that without a clock on the Uno. Runner up: ignoring duplicates, which risks double rows after a timed out POST that actually succeeded.
- **The Uno clamps, the server rejects out of range values (422)**: the Uno clamps its converted values, so one noisy channel never drops a whole reading. The server bounds are a sanity check that only a bug or broken wiring trips, and bad data never reaches the history. Runner up: store and flag.
- **One clock, one row lock, idempotent duplicates** (added after the cross check): every time for a request comes from one Node `Date`, so the evaluation subtractions share a clock. The POST and the offline tick lock the `board_state` row, so they can't race on the open fault index. Duplicates are handled by the unique index alone (an earlier `last_seq` rule added risk for no gain).
- **`online` means "no open offline fault"** (added after the cross check): with a single definition, the badge and the alert can never disagree after a server restart.
- **SSE events `reading`, `fault` and `board`**: the app writes each one into its own TanStack Query cache entry and never works out a transition itself. Runner up: one full snapshot event.
- **Postgres enums for `fault_type` and `locale`** (my call): Drizzle maps them to TS unions, and adding a value is one `ALTER TYPE ... ADD VALUE` migration. Runner up: text with a check constraint.
- **`real` (4 byte float) for sensor values** (my call): about 7 significant digits is far more than a 10 bit ADC gives. Runner up: `double precision`.
- **bigint identity keys** (my call): ordered and compact, a natural cursor for history paging, and nothing is exposed that needs to be unguessable. Runner up: UUIDs.
- **Severity as a fixed map in shared code, not stored** (my call): it's a property of the type, used by the design system's ok, warning and critical colors. Runner up: a severity bit on the wire.
- **FK `on delete restrict` plus a prune that skips linked rows** (my call): the database itself guarantees a fault's snapshot survives, even if the prune query has a bug. Runner up: `set null`.
- **`settings` read at boot** (my call): with one instance and no settings API yet, a restart is a simple, explicit way to apply a change. Runner up: periodic reload.
- **A reference serial parser in TypeScript** (my call): it turns the CSV format into executable, tested documentation with golden fixtures that the C++ code in feature 5 must match. Runner up: prose only, which drifts.
- **Retry a failed push once after 5 s** (engineer's pick): this survives a short network blip, and a null `push_sent_at` honestly records a missed alert. Runner up: no retry.
- **Offline after 30 s** (engineer's pick): six missed posts, quick enough to show on stage, and tolerant of one slow retry. Feature 9 may tune it.
