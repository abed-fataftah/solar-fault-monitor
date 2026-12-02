// Serial protocol, ESP32 side, version 1.
// Spec: docs/specs/0002-data-model-message-format/index.md
// The ESP32 checks the checksum, the version and the length, then copies the
// fields into the JSON body (ReadingPostSchema in packages/shared). It never
// decodes fault names, so new fault bits need no change here.
#pragma once

#include <stdint.h>

constexpr uint8_t PROTOCOL_VERSION = 1;

// Lines longer than this are dropped (and logged with a running drop count).
constexpr uint8_t MAX_LINE_LENGTH = 160;

// Fields in an `R` reading line, including the type and the version.
constexpr uint8_t READING_FIELD_COUNT = 16;

// XOR of every byte from the line start up to (not including) '*'.
static inline uint8_t protocolChecksum(const char *body, uint16_t length) {
  uint8_t sum = 0;
  for (uint16_t i = 0; i < length; i++) sum ^= (uint8_t)body[i];
  return sum;
}
