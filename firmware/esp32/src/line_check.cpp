#include "line_check.h"

#include <string.h>

#include "protocol.h"

namespace {

constexpr size_t CONFIG_FIELDS_MAX = 24;

bool isDigit(char c) { return c >= '0' && c <= '9'; }

int hexValue(char c) {
  if (isDigit(c)) return c - '0';
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;  // lowercase is refused, like the shared parser
}

// Digits only, at most 10 of them, value within uint32. Sets `out`.
bool parseUint32(const char *text, uint32_t &out) {
  const size_t length = strlen(text);
  if (length == 0 || length > 10) return false;
  uint64_t value = 0;
  for (size_t i = 0; i < length; i++) {
    if (!isDigit(text[i])) return false;
    value = value * 10 + static_cast<uint64_t>(text[i] - '0');
  }
  if (value > UINT32_MAX) return false;
  out = static_cast<uint32_t>(value);
  return true;
}

uint8_t countBits(uint8_t value) {
  uint8_t count = 0;
  for (; value != 0; value &= value - 1) count++;
  return count;
}

// Empty, or digit groups joined by ':'. Returns the number of ages, or -1.
int countAges(const char *text) {
  if (*text == '\0') return 0;
  int count = 0;
  const char *start = text;
  for (const char *p = text;; p++) {
    if (*p == ':' || *p == '\0') {
      char age[12];
      const size_t length = static_cast<size_t>(p - start);
      if (length == 0 || length >= sizeof age) return -1;
      memcpy(age, start, length);
      age[length] = '\0';
      uint32_t ignored;
      if (!parseUint32(age, ignored)) return -1;
      count++;
      if (*p == '\0') return count;
      start = p + 1;
    }
  }
}

CheckedLine dropped(DropReason reason) { return {false, reason, LineKind::Reading, 0, 0, 0}; }

CheckedLine checkReading(char **fields, size_t count) {
  if (count != READING_FIELD_COUNT) return dropped(DropReason::Count);
  uint32_t seq, flags, mask;
  if (!parseUint32(fields[2], seq) || !parseUint32(fields[3], flags) || !parseUint32(fields[4], mask)) {
    return dropped(DropReason::Field);
  }
  if (flags > 255 || mask > 255) return dropped(DropReason::Field);
  // Values and raw counts: fields 5 to 14.
  for (size_t i = 5; i <= 14; i++) {
    if (!isPlainDecimal(fields[i], strlen(fields[i]))) return dropped(DropReason::Field);
  }
  const int ages = countAges(fields[15]);
  if (ages < 0 || ages != countBits(static_cast<uint8_t>(mask))) return dropped(DropReason::Field);
  return {true, DropReason::Field, LineKind::Reading, seq, static_cast<uint8_t>(flags),
          static_cast<uint8_t>(mask)};
}

CheckedLine checkConfig(char **fields, size_t count) {
  if (count > CONFIG_FIELDS_MAX) return dropped(DropReason::Config);
  for (size_t i = 2; i < count; i++) {
    const char *equals = strchr(fields[i], '=');
    if (equals == nullptr || equals == fields[i]) return dropped(DropReason::Config);
    if (!isPlainDecimal(equals + 1, strlen(equals + 1))) return dropped(DropReason::Config);
  }
  return {true, DropReason::Config, LineKind::Config, 0, 0, 0};
}

}  // namespace

const char *dropReasonName(DropReason reason) {
  switch (reason) {
    case DropReason::Length: return "length";
    case DropReason::Malformed: return "malformed";
    case DropReason::Checksum: return "checksum";
    case DropReason::Type: return "type";
    case DropReason::Version: return "version";
    case DropReason::Count: return "count";
    case DropReason::Field: return "field";
    case DropReason::Config: return "config";
  }
  return "unknown";
}

bool isPlainDecimal(const char *text, size_t length) {
  size_t i = 0;
  if (i < length && text[i] == '-') i++;
  const size_t intStart = i;
  while (i < length && isDigit(text[i])) i++;
  const size_t intLength = i - intStart;
  if (intLength == 0) return false;
  if (intLength > 1 && text[intStart] == '0') return false;
  if (i == length) return true;
  if (text[i] != '.') return false;
  i++;
  const size_t fracStart = i;
  while (i < length && isDigit(text[i])) i++;
  return i > fracStart && i == length;
}

size_t splitFields(char *text, char **fields, size_t maxFields) {
  size_t count = 0;
  char *start = text;
  for (char *p = text;; p++) {
    if (*p == ',' || *p == '\0') {
      const bool end = *p == '\0';
      *p = '\0';
      if (count < maxFields) fields[count] = start;
      count++;
      if (end) return count;
      start = p + 1;
    }
  }
}

CheckedLine checkLine(const char *line, size_t length) {
  if (length > MAX_LINE_LENGTH) return dropped(DropReason::Length);

  const char *star = nullptr;
  for (size_t i = length; i > 0; i--) {
    if (line[i - 1] == '*') {
      star = line + i - 1;
      break;
    }
  }
  if (star == nullptr || line + length - star != 3) return dropped(DropReason::Malformed);
  const int high = hexValue(star[1]);
  const int low = hexValue(star[2]);
  if (high < 0 || low < 0) return dropped(DropReason::Malformed);

  const size_t bodyLength = static_cast<size_t>(star - line);
  if (protocolChecksum(line, bodyLength) != static_cast<uint8_t>(high * 16 + low)) {
    return dropped(DropReason::Checksum);
  }

  char body[MAX_LINE_LENGTH + 1];
  memcpy(body, line, bodyLength);
  body[bodyLength] = '\0';
  char *fields[CONFIG_FIELDS_MAX];
  const size_t count = splitFields(body, fields, CONFIG_FIELDS_MAX);

  const bool reading = strcmp(fields[0], "R") == 0;
  if (!reading && strcmp(fields[0], "C") != 0) return dropped(DropReason::Type);
  uint32_t version;
  if (count < 2 || !parseUint32(fields[1], version) || version != PROTOCOL_VERSION ||
      strcmp(fields[1], "1") != 0) {
    return dropped(DropReason::Version);
  }
  return reading ? checkReading(fields, count) : checkConfig(fields, count);
}
