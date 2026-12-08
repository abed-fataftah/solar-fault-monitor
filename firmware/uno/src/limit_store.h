// The Uno's EEPROM record of the limits set from the app (spec 0014, AC-8),
// at address 0, 15 bytes:
//   magic 0x4C, layout 1, float overheatC, float lowOutputW, float shadingPct,
//   checksum (XOR of the 14 bytes before it)
// Encoding and checking are pure (also built in the `native` env); main.cpp
// does the EEPROM reads and writes.
#pragma once

#include <stdint.h>

#include "limits.h"

constexpr uint16_t LIMIT_RECORD_ADDRESS = 0;
constexpr uint8_t LIMIT_RECORD_SIZE = 15;
constexpr uint8_t LIMIT_RECORD_MAGIC = 0x4C;
constexpr uint8_t LIMIT_RECORD_LAYOUT = 1;

struct LimitRecord {
  uint8_t bytes[LIMIT_RECORD_SIZE];
};

LimitRecord encodeLimitRecord(const Limits &limits);

// Writes `defaults` with the stored `ot`, `lo` and `sh` into `out` and returns
// true when the magic, layout and checksum match and every value passes the
// `L` line checks; otherwise returns false (boot then uses `defaults`).
bool decodeLimitRecord(const LimitRecord &record, const Limits &defaults, Limits &out);
