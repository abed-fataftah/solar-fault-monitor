# Shared (`@solar/shared`)

## Overview

The one place the server and the app agree on: API route paths, Zod schemas for readings, faults and push subscriptions, the types inferred from them, and the Arabic and English strings used by both screens and push notifications. Consumed as TypeScript source (no build step).

## Key files

| File | Owns |
|---|---|
| `src/index.ts` | Public exports and `API_ROUTES` |
| `src/readings/`, `src/faults/` | Reading and fault schemas, `decodeFaultMask`, fault ages to `detected_at` |
| `src/serial/` | Uno `R` line parsing with checksum (`parseSerialLine`, `toReadingPost`) and test fixtures |
| `src/api/` | App DTOs, SSE events, the reading series, `formatValue` |
| `src/limits/`, `src/eval/` | Limits and evaluation contracts |
| `src/text/` | `interpolate`, `formatDuration` |
| `src/result.ts` | The typed `Result` (`{ ok: true, value } \| { ok: false, error }`) |
| `locales/{ar,en}.json` | UI and push text; `ar.reviewed.json` lists the reviewed Arabic keys |

## Commands

```bash
corepack pnpm --filter @solar/shared typecheck
corepack pnpm --filter @solar/shared test
```

## Conventions

- Pure code only: no I/O, no Node or DOM APIs, so it runs on both sides.
- Define a Zod schema first, then export its type with `z.infer`; never hand write a type that duplicates a schema.
- Fault types are a closed union; consumers `switch` on them exhaustively.
- The ESP32 JSON message format lives here as a schema, and `firmware/` must match it field for field.

## Gotchas

- `exports` points at `src/index.ts`: the server's tsup config inlines it (`noExternal`) and Vite reads it as source. Do not add a separate build.
- Changing a schema changes the board contract too; update the firmware and spec for feature 3 together.

## Related specs

- [0001 Stack and architecture](../../docs/specs/0001-stack-architecture/index.md)
- [0002 Data model and message format](../../docs/specs/0002-data-model-message-format/index.md) (the contract this package implements)

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
