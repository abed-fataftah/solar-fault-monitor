#include "body.h"

#include <ArduinoJson.h>
#include <stdlib.h>
#include <string.h>

#include "config.h"
#include "line_check.h"

namespace {

void addAges(JsonArray ages, char *text, uint32_t holdMs) {
  if (*text == '\0') return;
  char *rest = nullptr;
  for (char *part = strtok_r(text, ":", &rest); part != nullptr; part = strtok_r(nullptr, ":", &rest)) {
    const uint64_t age = strtoull(part, nullptr, 10) + holdMs;
    ages.add(static_cast<uint32_t>(age > AGE_MS_MAX ? AGE_MS_MAX : age));
  }
}

// Copies every key=value pair of the config line; values stay as text.
void addLimits(JsonObject limits, char *configText) {
  char *star = strrchr(configText, '*');
  if (star != nullptr) *star = '\0';
  char *fields[24];
  const size_t count = splitFields(configText, fields, 24);
  for (size_t i = 2; i < count && i < 24; i++) {
    char *equals = strchr(fields[i], '=');
    if (equals == nullptr) continue;
    *equals = '\0';
    limits[fields[i]] = serialized(static_cast<const char *>(equals + 1));
  }
}

}  // namespace

size_t buildBody(char *out, size_t outSize, const ReadingBox &reading, const ConfigBox *config,
                 uint32_t nowMs) {
  // Work on copies: the field pointers below must outlive serializeJson.
  char line[sizeof reading.text];
  memcpy(line, reading.text, sizeof line);
  char *star = strrchr(line, '*');
  if (star != nullptr) *star = '\0';
  char *fields[READING_FIELD_COUNT];
  if (splitFields(line, fields, READING_FIELD_COUNT) != READING_FIELD_COUNT) return 0;

  char configText[sizeof(ConfigBox::text)];
  if (config != nullptr) memcpy(configText, config->text, sizeof configText);

  JsonDocument doc;
  doc["v"] = PROTOCOL_VERSION;
  doc["sessionId"] = reading.sessionId;
  doc["seq"] = reading.seq;
  doc["flags"] = reading.flags;
  doc["faultMask"] = reading.mask;
  addAges(doc["faultAgesMs"].to<JsonArray>(), fields[15], nowMs - reading.arrivedMs);
  doc["voltageV"] = serialized(static_cast<const char *>(fields[5]));
  doc["currentA"] = serialized(static_cast<const char *>(fields[6]));
  doc["tempC"] = serialized(static_cast<const char *>(fields[7]));
  doc["lightPct"] = serialized(static_cast<const char *>(fields[8]));
  doc["dustPct"] = serialized(static_cast<const char *>(fields[9]));
  JsonObject raw = doc["raw"].to<JsonObject>();
  raw["voltage"] = serialized(static_cast<const char *>(fields[10]));
  raw["current"] = serialized(static_cast<const char *>(fields[11]));
  raw["temp"] = serialized(static_cast<const char *>(fields[12]));
  raw["light"] = serialized(static_cast<const char *>(fields[13]));
  raw["dust"] = serialized(static_cast<const char *>(fields[14]));
  if (config != nullptr) addLimits(doc["limits"].to<JsonObject>(), configText);

  if (doc.overflowed() || measureJson(doc) >= outSize) return 0;
  return serializeJson(doc, out, outSize);
}
