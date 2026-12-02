#include "line_builder.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "protocol.h"

namespace {

// Appends to a fixed buffer, never past its end (the longest real line is
// about 118 characters, so truncation means a bug, and the ESP32 would then
// drop the line for its checksum rather than act on it).
struct Writer {
  char *buf;
  uint8_t len;
};

void appendText(Writer &w, const char *text) {
  while (*text != '\0' && w.len < LINE_BUFFER_SIZE - 1) w.buf[w.len++] = *text++;
  w.buf[w.len] = '\0';
}

void appendChar(Writer &w, char c) {
  const char text[2] = {c, '\0'};
  appendText(w, text);
}

void appendUnsigned(Writer &w, uint32_t value) {
  char text[11];
  ultoa(value, text, 10);
  appendText(w, text);
}

void appendDecimal(Writer &w, float value, uint8_t decimals) {
  char text[16];
  dtostrf(value, 1, decimals, text);
  appendText(w, text);
}

void appendLimit(Writer &w, const char *key, float value, uint8_t decimals) {
  appendChar(w, ',');
  appendText(w, key);
  appendChar(w, '=');
  appendDecimal(w, value, decimals);
}

uint8_t finishWithChecksum(Writer &w) {
  const uint8_t sum = protocolChecksum(w.buf, w.len);
  char text[4];
  snprintf(text, sizeof text, "*%02X", sum);
  appendText(w, text);
  return w.len;
}

uint32_t cappedAge(uint32_t ageMs) { return ageMs > FAULT_AGE_MAX_MS ? FAULT_AGE_MAX_MS : ageMs; }

}  // namespace

uint8_t buildReadingLine(char *out, const ReadingLineInput &input) {
  Writer w = {out, 0};
  out[0] = '\0';
  appendText(w, "R,");
  appendUnsigned(w, PROTOCOL_VERSION);
  appendChar(w, ',');
  appendUnsigned(w, input.seq);
  appendChar(w, ',');
  appendUnsigned(w, input.faults.flags);
  appendChar(w, ',');
  appendUnsigned(w, input.faults.mask);
  appendChar(w, ',');
  appendDecimal(w, input.values.voltageV, 2);
  appendChar(w, ',');
  appendDecimal(w, input.values.currentA, 3);
  appendChar(w, ',');
  appendDecimal(w, input.values.tempC, 1);
  appendChar(w, ',');
  appendDecimal(w, input.values.lightPct, 0);
  appendChar(w, ',');
  appendDecimal(w, input.values.dustPct, 0);
  appendChar(w, ',');
  appendUnsigned(w, input.raw.voltage);
  appendChar(w, ',');
  appendUnsigned(w, input.raw.current);
  appendChar(w, ',');
  appendUnsigned(w, input.raw.temp);
  appendChar(w, ',');
  appendUnsigned(w, input.raw.light);
  appendChar(w, ',');
  appendUnsigned(w, input.raw.dust);
  appendChar(w, ',');
  bool first = true;
  for (uint8_t bit = 0; bit < FAULT_BIT_COUNT; bit++) {
    if ((input.faults.mask & (1u << bit)) == 0) continue;
    if (!first) appendChar(w, ':');
    appendUnsigned(w, cappedAge(input.faults.agesMs[bit]));
    first = false;
  }
  return finishWithChecksum(w);
}

uint8_t buildConfigLine(char *out, const Limits &limits) {
  Writer w = {out, 0};
  out[0] = '\0';
  appendText(w, "C,");
  appendUnsigned(w, PROTOCOL_VERSION);
  appendLimit(w, LIMIT_KEY_OVERHEAT, limits.overheatC, LIMIT_DECIMALS_OVERHEAT);
  appendLimit(w, LIMIT_KEY_PANEL_CUT, limits.panelCutV, LIMIT_DECIMALS_PANEL_CUT);
  appendLimit(w, LIMIT_KEY_LOW_OUTPUT, limits.lowOutputW, LIMIT_DECIMALS_LOW_OUTPUT);
  appendLimit(w, LIMIT_KEY_SHADING, limits.shadingPct, LIMIT_DECIMALS_SHADING);
  appendLimit(w, LIMIT_KEY_DARK, limits.darkPct, LIMIT_DECIMALS_DARK);
  return finishWithChecksum(w);
}
