#include "limits_line.h"

#include <ArduinoJson.h>
#include <stdio.h>

#include "protocol.h"

DownLimits parseDownLimits(const char *body, size_t length) {
  if (body == nullptr || length == 0 || length > RESPONSE_BODY_MAX) return NO_DOWN_LIMITS;

  // Keep only `limits`; the rest of the answer (`ok`, `duplicate`) is ignored.
  JsonDocument filter;
  filter["limits"] = true;
  JsonDocument doc;
  if (deserializeJson(doc, body, length, DeserializationOption::Filter(filter))) return NO_DOWN_LIMITS;

  JsonVariantConst limits = doc["limits"];
  if (!limits["ot"].is<float>() || !limits["lo"].is<float>() || !limits["sh"].is<float>()) {
    return NO_DOWN_LIMITS;
  }
  return {true, limits["ot"].as<float>(), limits["lo"].as<float>(), limits["sh"].as<float>()};
}

size_t buildLimitsLine(char *out, size_t outSize, const DownLimits &limits) {
  if (!limits.valid || outSize < 4) return 0;
  const int body = snprintf(out, outSize, "L,%u,ot=%.1f,lo=%.2f,sh=%.0f",
                            static_cast<unsigned>(PROTOCOL_VERSION), static_cast<double>(limits.ot),
                            static_cast<double>(limits.lo), static_cast<double>(limits.sh));
  if (body < 0 || static_cast<size_t>(body) + 3 >= outSize) return 0;
  const uint8_t sum = protocolChecksum(out, static_cast<uint16_t>(body));
  const int total = body + snprintf(out + body, outSize - static_cast<size_t>(body), "*%02X", sum);
  return static_cast<size_t>(total);
}
