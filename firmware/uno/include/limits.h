// Fault limits sent on the `C` line. Placeholders from spec 0002 until
// features 6 and 9 set the real values. Each limit keeps the decimals it is
// printed with, so the line matches spec 0002's golden config line exactly.
#pragma once

#include <stdint.h>

struct Limits {
  float overheatC;      // ot
  float panelCutV;      // pc
  float lowOutputW;     // lo
  float shadingPct;     // sh
  float darkPct;        // dk
};

constexpr Limits LIMITS = {60.0f, 1.00f, 2.50f, 30.0f, 10.0f};

constexpr uint8_t LIMIT_DECIMALS_OVERHEAT = 1;
constexpr uint8_t LIMIT_DECIMALS_PANEL_CUT = 2;
constexpr uint8_t LIMIT_DECIMALS_LOW_OUTPUT = 2;
constexpr uint8_t LIMIT_DECIMALS_SHADING = 0;
constexpr uint8_t LIMIT_DECIMALS_DARK = 0;
