// Validates one serial line from the Uno (spec 0002 "Serial line", spec 0003
// AC-7). Pure: no Serial, no globals. The caller has already stripped '\r'
// and the '\n', and set comment lines ('#') aside.
#pragma once

#include <stddef.h>
#include <stdint.h>

enum class DropReason : uint8_t {
  Length,    // more than 160 characters
  Malformed, // no '*' or a checksum that is not 2 uppercase hex digits
  Checksum,
  Type,
  Version,
  Count,     // wrong field count on an R line
  Field,     // an R number, ages or age count problem
  Config,    // a C pair without a key or with a value that is not a number
};
constexpr uint8_t DROP_REASON_COUNT = 8;

const char *dropReasonName(DropReason reason);

enum class LineKind : uint8_t { Reading, Config };

struct CheckedLine {
  bool ok;
  DropReason reason;  // when !ok
  LineKind kind;      // when ok
  uint32_t seq;       // R only
  uint8_t flags;      // R only
  uint8_t mask;       // R only
};

CheckedLine checkLine(const char *line, size_t length);

// Number text the ESP32 may copy straight into JSON: -?(0|[1-9]\d*)(\.\d+)?
// (spec 0003 allows -?\d+(\.\d+)?; leading zeros are refused too, because
// JSON does not allow them).
bool isPlainDecimal(const char *text, size_t length);

// Splits `text` in place at every ',' (each ',' becomes '\0'). Fills up to
// `maxFields` pointers and returns the real field count, which may be larger.
size_t splitFields(char *text, char **fields, size_t maxFields);
