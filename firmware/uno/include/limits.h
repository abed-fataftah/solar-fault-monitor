// Fault limits sent on the `C` line, and the Uno only rule constants (specs
// 0005 and 0008). Each limit keeps the decimals it is printed with on the `C`
// line. Every clear threshold is derived from its limit, so moving one limit
// (feature 13) moves both of its thresholds together. `LIMITS` is the
// default: the app can replace `ot`, `lo` and `sh` (spec 0014, `L` line).
//
// `lowOutputW` and `BRIGHT_PCT` are placeholders until the desk calibration
// (spec 0008, "Desk calibration"); `panelCutV`, `shadingPct` and `darkPct`
// are kept unless the calibration says otherwise.
#pragma once

#include <stdint.h>

struct Limits {
  float overheatC;      // ot
  float panelCutV;      // pc
  float lowOutputW;     // lo
  float shadingPct;     // sh, a whole number
  float darkPct;        // dk, a whole number
};

constexpr Limits LIMITS = {50.0f, 1.00f, 2.50f, 30.0f, 10.0f};

// Shared timing for every fault rule (spec 0005, reused by spec 0008).
constexpr uint8_t FAULT_CONFIRM_READINGS = 3;    // readings in a row meeting the open condition
constexpr uint32_t FAULT_MIN_OPEN_MS = 10000;    // an open fault stays open at least this long

// Overheat (spec 0005): clears at `overheatC - OVERHEAT_CLEAR_GAP_C`.
constexpr float OVERHEAT_CLEAR_GAP_C = 4.0f;

// Light rules (spec 0008). A reading is bright at or above BRIGHT_PCT; panel
// cut and low output are judged only then. Uno only, not on the `C` line.
constexpr float BRIGHT_PCT = 60.0f;              // placeholder until the desk calibration
constexpr float DARK_CLEAR_GAP_PCT = 5.0f;       // dark turns off at dk + 5
constexpr float SHADING_CLEAR_GAP_PCT = 5.0f;    // shading clears at sh + 5
constexpr float PANEL_CUT_CLEAR_GAP_V = 0.5f;    // panel cut clears at pc + 0.5
constexpr float LOW_OUTPUT_CLEAR_FACTOR = 1.2f;  // low output clears at lo x 1.2
// Shading needs a sudden drop: its first reading at most this long after the
// last bright one, so a slow dusk or a dim room never raises it.
constexpr uint32_t SHADE_DROP_WINDOW_MS = 10000;

static_assert(LIMITS.darkPct + DARK_CLEAR_GAP_PCT <= LIMITS.shadingPct,
              "dk + 5 must not reach sh: night and shading would overlap");
static_assert(LIMITS.shadingPct + SHADING_CLEAR_GAP_PCT < BRIGHT_PCT,
              "sh + 5 must stay below BRIGHT_PCT");
static_assert(LIMITS.panelCutV > 0.0f, "pc must be above 0");
static_assert(LIMITS.lowOutputW > 0.0f, "lo must be above 0");
static_assert(LOW_OUTPUT_CLEAR_FACTOR > 1.0f, "low output must clear above lo");

// Ranges the app may set over the `L` line (spec 0014, AC-7). Kept equal to
// LIMIT_RANGES in packages/shared/src/limits/limits.ts and the `settings`
// checks; apps/server/src/limits/limits-drift.test.ts fails CI when they part.
// The `sh` range keeps dk + 5 <= sh and sh + 5 < BRIGHT_PCT for every value.
constexpr float OVERHEAT_MIN_C = 30.0f;
constexpr float OVERHEAT_MAX_C = 80.0f;
constexpr float LOW_OUTPUT_MIN_W = 0.5f;
constexpr float LOW_OUTPUT_MAX_W = 20.0f;
constexpr float SHADING_MIN_PCT = 15.0f;
constexpr float SHADING_MAX_PCT = 54.0f;

static_assert(LIMITS.darkPct + DARK_CLEAR_GAP_PCT <= SHADING_MIN_PCT,
              "the lowest sh must stay clear of night");
static_assert(SHADING_MAX_PCT + SHADING_CLEAR_GAP_PCT < BRIGHT_PCT,
              "the highest sh + 5 must stay below BRIGHT_PCT");

constexpr uint8_t LIMIT_DECIMALS_OVERHEAT = 1;
constexpr uint8_t LIMIT_DECIMALS_PANEL_CUT = 2;
constexpr uint8_t LIMIT_DECIMALS_LOW_OUTPUT = 2;
constexpr uint8_t LIMIT_DECIMALS_SHADING = 0;
constexpr uint8_t LIMIT_DECIMALS_DARK = 0;

// Demo fault button timing (spec 0009). The pin is PIN_DEMO_BUTTON in pins.h;
// these live here so the pure demo logic also builds in the `native` env.
constexpr uint32_t BUTTON_DEBOUNCE_MS = 30;
constexpr uint32_t DEMO_LONG_PRESS_MS = 2000;
constexpr uint32_t DEMO_MIN_STEP_MS = FAULT_MIN_OPEN_MS;  // the same 10 s rule as real faults
constexpr uint32_t DEMO_IDLE_EXIT_MS = 300000UL;          // 5 minutes with no accepted press
constexpr uint32_t DEMO_CLICK_MS = 40;
