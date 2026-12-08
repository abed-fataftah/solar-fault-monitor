// Serial protocol, Uno side, version 1.
// Spec: docs/specs/0002-data-model-message-format/index.md
// Mirrors packages/shared/src/faults/faults.ts (the single source of truth).
// Changing a fault bit or a limit key means bumping PROTOCOL_VERSION on both sides.
#pragma once

#include <stdint.h>

constexpr uint8_t PROTOCOL_VERSION = 1;

// Longest line the ESP32 accepts; a typical reading line is about 70 characters.
constexpr uint8_t MAX_LINE_LENGTH = 160;

// Fault bits in the `mask` field. Bits 4 to 7 are reserved and never set in v1.
constexpr uint8_t FAULT_BIT_OVERHEAT = 1u << 0;
constexpr uint8_t FAULT_BIT_LOW_OUTPUT = 1u << 1;
constexpr uint8_t FAULT_BIT_PANEL_CUT = 1u << 2;
constexpr uint8_t FAULT_BIT_SHADING = 1u << 3;
constexpr uint8_t FAULT_MASK_VALID = 0x0F;

// Bits in the `flags` field.
constexpr uint8_t FLAG_BIT_DARK = 1u << 0;  // night: a normal state, never a fault; no shading while set
constexpr uint8_t FLAG_BIT_DEMO = 1u << 1;  // demo button cycle running

// Config line keys (`C,1,ot=60.0,...`). The values come from features 6 and 9.
constexpr char LIMIT_KEY_OVERHEAT[] = "ot";  // degrees C
constexpr char LIMIT_KEY_PANEL_CUT[] = "pc";  // volts
constexpr char LIMIT_KEY_LOW_OUTPUT[] = "lo";  // watts
constexpr char LIMIT_KEY_SHADING[] = "sh";  // light percent
constexpr char LIMIT_KEY_DARK[] = "dk";  // light percent

// The `L` line, ESP32 to Uno (spec 0014), on pin 9:
//   L,1,ot=45.0,lo=2.50,sh=30*46
// The same XOR checksum; keys in a fixed order with 1, 2 and 0 decimals. The
// Uno applies it only when every value is in range, then confirms on a `C` line.
constexpr uint8_t LIMITS_LINE_BUFFER_SIZE = 48;

// Ages are capped so a fault open longer than a day never breaks posting.
constexpr uint32_t FAULT_AGE_MAX_MS = 86399999UL;

// Every reading line, every second.
constexpr uint32_t READING_INTERVAL_MS = 1000UL;
// Config line: every 5 s for the first minute after boot, then every 60 s.
constexpr uint32_t CONFIG_FAST_INTERVAL_MS = 5000UL;
constexpr uint32_t CONFIG_FAST_PERIOD_MS = 60000UL;
constexpr uint32_t CONFIG_SLOW_INTERVAL_MS = 60000UL;

// XOR of every byte from the line start up to (not including) '*'.
// Printed after '*' as 2 uppercase hex digits.
static inline uint8_t protocolChecksum(const char *body, uint16_t length) {
  uint8_t sum = 0;
  for (uint16_t i = 0; i < length; i++) sum ^= (uint8_t)body[i];
  return sum;
}
