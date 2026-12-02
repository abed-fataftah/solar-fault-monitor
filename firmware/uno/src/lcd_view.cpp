#include "lcd_view.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

#include "conversions.h"

namespace {

void append(char *out, uint8_t &len, const char *text) {
  while (*text != '\0' && len < LCD_COLUMNS) out[len++] = *text++;
}

void appendDecimal(char *out, uint8_t &len, float value, uint8_t decimals) {
  char text[12];
  dtostrf(value, 1, decimals, text);
  append(out, len, text);
}

void appendInteger(char *out, uint8_t &len, long value) {
  char text[12];
  ltoa(value, text, 10);
  append(out, len, text);
}

void padTo16(char *out, uint8_t len) {
  while (len < LCD_COLUMNS) out[len++] = ' ';
  out[LCD_COLUMNS] = '\0';
}

}  // namespace

void formatLcdLine1(char *out, const Readings &values) {
  uint8_t len = 0;
  const float watts = wattage(values.voltageV, values.currentA);
  appendDecimal(out, len, values.voltageV, 1);
  append(out, len, "V ");
  // Decimals switch on the value as it would print, so 9.996 A shows as 10.0A.
  appendDecimal(out, len, values.currentA, values.currentA < 9.995f ? 2 : 1);
  append(out, len, "A ");
  appendDecimal(out, len, watts, watts < 9.95f ? 1 : 0);
  append(out, len, "W");
  padTo16(out, len);
}

void formatLcdLine2(char *out, const Readings &values) {
  uint8_t len = 0;
  appendInteger(out, len, lround(values.tempC));
  append(out, len, "C L");
  appendInteger(out, len, lround(values.lightPct));
  append(out, len, "% D");
  appendInteger(out, len, lround(values.dustPct));
  append(out, len, "%");
  padTo16(out, len);
}
