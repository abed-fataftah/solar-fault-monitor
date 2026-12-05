#include "limit_store.h"

#include <string.h>

#include "limits_line.h"

namespace {

constexpr uint8_t CHECKSUM_AT = LIMIT_RECORD_SIZE - 1;

uint8_t recordChecksum(const LimitRecord &record) {
  uint8_t sum = 0;
  for (uint8_t i = 0; i < CHECKSUM_AT; i++) sum ^= record.bytes[i];
  return sum;
}

}  // namespace

LimitRecord encodeLimitRecord(const Limits &limits) {
  LimitRecord record = {};
  record.bytes[0] = LIMIT_RECORD_MAGIC;
  record.bytes[1] = LIMIT_RECORD_LAYOUT;
  memcpy(record.bytes + 2, &limits.overheatC, sizeof(float));
  memcpy(record.bytes + 6, &limits.lowOutputW, sizeof(float));
  memcpy(record.bytes + 10, &limits.shadingPct, sizeof(float));
  record.bytes[CHECKSUM_AT] = recordChecksum(record);
  return record;
}

bool decodeLimitRecord(const LimitRecord &record, const Limits &defaults, Limits &out) {
  if (record.bytes[0] != LIMIT_RECORD_MAGIC || record.bytes[1] != LIMIT_RECORD_LAYOUT) return false;
  if (record.bytes[CHECKSUM_AT] != recordChecksum(record)) return false;
  float ot, lo, sh;
  memcpy(&ot, record.bytes + 2, sizeof(float));
  memcpy(&lo, record.bytes + 6, sizeof(float));
  memcpy(&sh, record.bytes + 10, sizeof(float));
  if (!adjustableLimitsOk(ot, lo, sh, defaults.darkPct)) return false;
  out = defaults;
  out.overheatC = ot;
  out.lowOutputW = lo;
  out.shadingPct = sh;
  return true;
}
