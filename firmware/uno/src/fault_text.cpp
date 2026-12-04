#include "fault_text.h"

namespace {

constexpr float TEMP_MIN_C = -40.0f;
constexpr float TEMP_MAX_C = 125.0f;
constexpr float VOLTAGE_MAX_V = 30.0f;
constexpr float POWER_MAX_W = 300.0f;
constexpr float LIGHT_MAX_PCT = 100.0f;

// The order faults take turns in, most severe first (spec 0008, AC-9).
constexpr uint8_t TURN_ORDER[FAULT_BIT_COUNT] = {
    FAULT_BIT_PANEL_CUT, FAULT_BIT_OVERHEAT, FAULT_BIT_LOW_OUTPUT, FAULT_BIT_SHADING,
};

void append(char *out, uint8_t &len, const char *text) {
  while (*text != '\0' && len < FAULT_TEXT_COLUMNS) out[len++] = *text++;
}

void appendChar(char *out, uint8_t &len, char ch) {
  if (len < FAULT_TEXT_COLUMNS) out[len++] = ch;
}

void padTo16(char *out, uint8_t len) {
  while (len < FAULT_TEXT_COLUMNS) out[len++] = ' ';
  out[FAULT_TEXT_COLUMNS] = '\0';
}

// Clamped to [lo, hi], rounded half away from zero to `decimals` (0 to 2):
// 64.25 with 1 -> "64.3", -40 with 1 -> "-40.0", 22.4 with 0 -> "22".
// NaN prints "--".
void appendNumber(char *out, uint8_t &len, float value, float lo, float hi, uint8_t decimals) {
  if (value != value) {  // NaN
    append(out, len, "--");
    return;
  }
  const float clamped = value < lo ? lo : (value > hi ? hi : value);
  const bool negative = clamped < 0.0f;
  const float magnitude = negative ? -clamped : clamped;
  uint32_t scale = 1;
  for (uint8_t i = 0; i < decimals; i++) scale *= 10;
  const uint32_t units = static_cast<uint32_t>(magnitude * static_cast<float>(scale) + 0.5f);
  const uint32_t whole = units / scale;

  if (negative && units != 0) appendChar(out, len, '-');
  char digits[6];
  uint8_t count = 0;
  uint32_t rest = whole;
  do {
    digits[count++] = static_cast<char>('0' + rest % 10);
    rest /= 10;
  } while (rest != 0 && count < sizeof(digits));
  while (count > 0) appendChar(out, len, digits[--count]);
  if (decimals == 0) return;
  appendChar(out, len, '.');
  uint32_t fraction = units % scale;
  for (uint32_t place = scale / 10; place > 0; place /= 10) {
    appendChar(out, len, static_cast<char>('0' + fraction / place));
    fraction %= place;
  }
}

void writeFault(char *out, uint8_t bit, const Readings &r) {
  uint8_t len = 0;
  switch (bit) {
    case FAULT_BIT_PANEL_CUT:
      append(out, len, "PANEL CUT ");
      appendNumber(out, len, r.voltageV, 0.0f, VOLTAGE_MAX_V, 2);
      appendChar(out, len, 'V');
      break;
    case FAULT_BIT_OVERHEAT:
      append(out, len, "OVERHEAT ");
      appendNumber(out, len, r.tempC, TEMP_MIN_C, TEMP_MAX_C, 1);
      appendChar(out, len, 'C');
      break;
    case FAULT_BIT_LOW_OUTPUT: {
      append(out, len, "LOW OUT ");
      appendNumber(out, len, r.voltageV * r.currentA, 0.0f, POWER_MAX_W, 2);
      appendChar(out, len, 'W');
      break;
    }
    default:  // FAULT_BIT_SHADING
      append(out, len, "SHADED ");
      appendNumber(out, len, r.lightPct, 0.0f, LIGHT_MAX_PCT, 0);
      appendChar(out, len, '%');
      break;
  }
  padTo16(out, len);
}

const char *demoStepText(DemoStep step) {
  switch (step) {
    case DEMO_OVERHEAT:
      return "DEMO OVERHEAT";
    case DEMO_SHADING:
      return "DEMO SHADED";
    case DEMO_LOW_OUTPUT:
      return "DEMO LOW OUT";
    case DEMO_PANEL_CUT:
      return "DEMO PANEL CUT";
  }
  return "DEMO";
}

}  // namespace

bool formatFaultLine2(char *out, uint8_t mask, const Readings &readings, uint32_t nowMs) {
  uint8_t open[FAULT_BIT_COUNT];
  uint8_t openCount = 0;
  for (uint8_t i = 0; i < FAULT_BIT_COUNT; i++) {
    if ((mask & TURN_ORDER[i]) != 0) open[openCount++] = TURN_ORDER[i];
  }
  if (openCount == 0) return false;
  writeFault(out, open[(nowMs / FAULT_TEXT_TURN_MS) % openCount], readings);
  return true;
}

void formatNightLine2(char *out, const Readings &readings) {
  uint8_t len = 0;
  append(out, len, "NIGHT L");
  appendNumber(out, len, readings.lightPct, 0.0f, LIGHT_MAX_PCT, 0);
  appendChar(out, len, '%');
  padTo16(out, len);
}

bool formatDemoLine2(char *out, const DemoState &demo) {
  if (!demo.active) return false;
  uint8_t len = 0;
  append(out, len, demo.pending == PENDING_END ? "DEMO END" : demoStepText(demo.step));
  padTo16(out, len);
  if (demo.pending == PENDING_NEXT) out[FAULT_TEXT_COLUMNS - 1] = '>';
  return true;
}
