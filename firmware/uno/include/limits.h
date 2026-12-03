// Fault limits sent on the `C` line. Overheat is real (spec 0005); the others
// stay spec 0002 placeholders until feature 9 sets them. Each limit keeps the
// decimals it is printed with on the `C` line.
#pragma once

#include <stdint.h>

struct Limits {
  float overheatC;      // ot
  float panelCutV;      // pc
  float lowOutputW;     // lo
  float shadingPct;     // sh
  float darkPct;        // dk
};

constexpr Limits LIMITS = {50.0f, 1.00f, 2.50f, 30.0f, 10.0f};

// Overheat rule (spec 0005). It clears at `overheatC - OVERHEAT_CLEAR_GAP_C`,
// so moving `overheatC` (feature 13) moves both thresholds together.
constexpr float OVERHEAT_CLEAR_GAP_C = 4.0f;
constexpr uint8_t FAULT_CONFIRM_READINGS = 3;    // readings in a row at or above the limit
constexpr uint32_t FAULT_MIN_OPEN_MS = 10000;    // an open fault stays open at least this long

constexpr uint8_t LIMIT_DECIMALS_OVERHEAT = 1;
constexpr uint8_t LIMIT_DECIMALS_PANEL_CUT = 2;
constexpr uint8_t LIMIT_DECIMALS_LOW_OUTPUT = 2;
constexpr uint8_t LIMIT_DECIMALS_SHADING = 0;
constexpr uint8_t LIMIT_DECIMALS_DARK = 0;
