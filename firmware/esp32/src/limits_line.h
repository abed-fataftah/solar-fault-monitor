// The downlink (spec 0014, AC-6): the limits the server sends back in its
// answer to a post, and the `L` line the ESP32 writes to the Uno on UART2 TX.
//   L,1,ot=<1 dp>,lo=<2 dp>,sh=<0 dp>*<XX>
// Pure, so it also builds in the `native` test env. GOLDEN_LIMITS_LINE in
// packages/shared/src/serial/fixtures.ts is the exact text both boards test.
#pragma once

#include <stddef.h>
#include <stdint.h>

// A 2xx body longer than this is ignored (the real one is about 60 bytes).
constexpr size_t RESPONSE_BODY_MAX = 256;
// The longest `L` line is under 40 characters; this leaves room for the '\0'.
constexpr size_t LIMITS_LINE_SIZE = 48;

struct DownLimits {
  bool valid;  // true only when the answer held all three numbers
  float ot;
  float lo;
  float sh;
};

constexpr DownLimits NO_DOWN_LIMITS = {false, 0.0f, 0.0f, 0.0f};

// Reads `limits` from a post answer. Anything missing, too long or not JSON
// gives NO_DOWN_LIMITS, so nothing is sent.
DownLimits parseDownLimits(const char *body, size_t length);

// Writes the `L` line (no line ending) into `out`; returns its length, or 0
// when it does not fit.
size_t buildLimitsLine(char *out, size_t outSize, const DownLimits &limits);
