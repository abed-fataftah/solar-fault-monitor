#include "limits_line.h"

#include <stdlib.h>
#include <string.h>

#include "protocol.h"

namespace {

int8_t hexValue(char c) {
  if (c >= '0' && c <= '9') return static_cast<int8_t>(c - '0');
  if (c >= 'A' && c <= 'F') return static_cast<int8_t>(c - 'A' + 10);
  return -1;
}

// Parses `text[0..length)` as a whole decimal number (no sign, no spaces).
bool parseNumber(const char *text, uint8_t length, float &out) {
  if (length == 0 || length > 12) return false;
  char copy[13];
  for (uint8_t i = 0; i < length; i++) {
    const char c = text[i];
    if (!((c >= '0' && c <= '9') || c == '.')) return false;
    copy[i] = c;
  }
  copy[length] = '\0';
  char *end = nullptr;
  const double value = strtod(copy, &end);
  if (end != copy + length) return false;
  out = static_cast<float>(value);
  return true;
}

}  // namespace

bool adjustableLimitsOk(float overheatC, float lowOutputW, float shadingPct, float darkPct) {
  // Written so a NaN fails every check.
  const bool inRange = overheatC >= OVERHEAT_MIN_C && overheatC <= OVERHEAT_MAX_C &&
                       lowOutputW >= LOW_OUTPUT_MIN_W && lowOutputW <= LOW_OUTPUT_MAX_W &&
                       shadingPct >= SHADING_MIN_PCT && shadingPct <= SHADING_MAX_PCT;
  return inRange && darkPct + DARK_CLEAR_GAP_PCT <= shadingPct &&
         shadingPct + SHADING_CLEAR_GAP_PCT < BRIGHT_PCT;
}

bool parseLimitsLine(const char *line, uint8_t length, const Limits &active, Limits &out) {
  // `<body>*XX`: the checksum is the last 3 characters.
  if (length < 6 || line[length - 3] != '*') return false;
  const int8_t high = hexValue(line[length - 2]);
  const int8_t low = hexValue(line[length - 1]);
  if (high < 0 || low < 0) return false;
  const uint8_t bodyLength = length - 3;
  if (protocolChecksum(line, bodyLength) != static_cast<uint8_t>(high * 16 + low)) return false;

  // `L,<version>`
  if (line[0] != 'L' || line[1] != ',') return false;
  uint8_t at = 2;
  uint16_t version = 0;
  const uint8_t versionStart = at;
  while (at < bodyLength && line[at] >= '0' && line[at] <= '9' && at - versionStart < 3) {
    version = static_cast<uint16_t>(version * 10 + (line[at] - '0'));
    at++;
  }
  if (at == versionStart || version != PROTOCOL_VERSION) return false;

  bool hasOt = false, hasLo = false, hasSh = false;
  float ot = 0.0f, lo = 0.0f, sh = 0.0f;
  while (at < bodyLength) {
    if (line[at] != ',') return false;
    at++;
    // `<key>=<value>` up to the next ',' or the body end.
    uint8_t end = at;
    while (end < bodyLength && line[end] != ',') end++;
    const char *pair = line + at;
    const uint8_t pairLength = end - at;
    if (pairLength < 4 || pair[2] != '=') return false;
    float value = 0.0f;
    if (!parseNumber(pair + 3, pairLength - 3, value)) return false;
    if (pair[0] == 'o' && pair[1] == 't' && !hasOt) {
      ot = value;
      hasOt = true;
    } else if (pair[0] == 'l' && pair[1] == 'o' && !hasLo) {
      lo = value;
      hasLo = true;
    } else if (pair[0] == 's' && pair[1] == 'h' && !hasSh) {
      sh = value;
      hasSh = true;
    } else {
      return false;  // unknown or repeated key
    }
    at = end;
  }
  if (!hasOt || !hasLo || !hasSh) return false;
  if (!adjustableLimitsOk(ot, lo, sh, active.darkPct)) return false;

  out = active;
  out.overheatC = ot;
  out.lowOutputW = lo;
  out.shadingPct = sh;
  return true;
}

bool sameAdjustableLimits(const Limits &a, const Limits &b) {
  return a.overheatC == b.overheatC && a.lowOutputW == b.lowOutputW && a.shadingPct == b.shadingPct;
}
