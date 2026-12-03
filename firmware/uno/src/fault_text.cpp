#include "fault_text.h"

#include "faults.h"

namespace {

constexpr float TEMP_MIN_C = -40.0f;
constexpr float TEMP_MAX_C = 125.0f;

void append(char *out, uint8_t &len, const char *text) {
  while (*text != '\0' && len < FAULT_TEXT_COLUMNS) out[len++] = *text++;
}

void appendChar(char *out, uint8_t &len, char ch) {
  if (len < FAULT_TEXT_COLUMNS) out[len++] = ch;
}

// One decimal, rounded half away from zero: 64.25 -> "64.3", -40 -> "-40.0".
void appendOneDecimal(char *out, uint8_t &len, float value) {
  const float clamped = value < TEMP_MIN_C ? TEMP_MIN_C : (value > TEMP_MAX_C ? TEMP_MAX_C : value);
  const bool negative = clamped < 0.0f;
  const float magnitude = negative ? -clamped : clamped;
  const uint32_t tenths = static_cast<uint32_t>(magnitude * 10.0f + 0.5f);
  const uint32_t whole = tenths / 10;

  if (negative && tenths != 0) appendChar(out, len, '-');
  char digits[6];
  uint8_t count = 0;
  uint32_t rest = whole;
  do {
    digits[count++] = static_cast<char>('0' + rest % 10);
    rest /= 10;
  } while (rest != 0 && count < sizeof(digits));
  while (count > 0) appendChar(out, len, digits[--count]);
  appendChar(out, len, '.');
  appendChar(out, len, static_cast<char>('0' + tenths % 10));
}

}  // namespace

bool formatFaultLine2(char *out, uint8_t mask, float tempC) {
  if ((mask & FAULT_BIT_OVERHEAT) == 0) return false;
  uint8_t len = 0;
  append(out, len, "OVERHEAT ");
  appendOneDecimal(out, len, tempC);
  appendChar(out, len, 'C');
  while (len < FAULT_TEXT_COLUMNS) out[len++] = ' ';
  out[FAULT_TEXT_COLUMNS] = '\0';
  return true;
}
