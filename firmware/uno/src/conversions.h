// Sensor conversions (spec 0003, "Sensor conversions"). Pure functions over
// the unrounded average raw count `r`. Every value is clamped into spec 0002's
// bounds, and NaN becomes the lower bound, so dtostrf never prints nan or inf.
#pragma once

#include <math.h>

#include "calibration.h"

constexpr float ADC_MAX_COUNT = 1023.0f;

// NaN fails `x >= lo`, so it lands on the lower bound.
inline float clampValue(float x, float lo, float hi) {
  if (!(x >= lo)) return lo;
  if (x > hi) return hi;
  return x;
}

inline float tempCFromRaw(float r) {
  return clampValue(r * ADC_VREF_V * 100.0f / ADC_MAX_COUNT, -40.0f, 125.0f);
}

inline float voltageVFromRaw(float r) {
  return clampValue(r * ADC_VREF_V / ADC_MAX_COUNT * VOLT_DIVIDER, 0.0f, 30.0f);
}

inline float currentAFromRaw(float r) {
  const float offset = r - ACS_ZERO_RAW;
  if (fabsf(offset) <= ACS_DEADBAND_RAW) return 0.0f;
  return clampValue(offset * ADC_VREF_V / ADC_MAX_COUNT / ACS_V_PER_A, 0.0f, 10.0f);
}

inline float lightPctFromRaw(float r) {
  const float pct = roundf((LIGHT_RAW_DARK - r) * 100.0f / (LIGHT_RAW_DARK - LIGHT_RAW_BRIGHT));
  return clampValue(pct, 0.0f, 100.0f);
}

inline float dustPctFromRaw(float r) {
  return clampValue(roundf(r * 100.0f / ADC_MAX_COUNT), 0.0f, 100.0f);
}

// Wattage, shown on the LCD only (never sent).
inline float wattage(float voltageV, float currentA) { return voltageV * currentA; }
