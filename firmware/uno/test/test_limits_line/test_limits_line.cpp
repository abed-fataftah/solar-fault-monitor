// Native Unity tests for the `L` line and the EEPROM record (spec 0014, AC-7
// and AC-8). Run on a PC: `pio test -e native`.
#include <math.h>
#include <string.h>
#include <unity.h>

#include "limit_store.h"
#include "limits_line.h"
#include "protocol.h"

namespace {

// The same text as GOLDEN_LIMITS_LINE in packages/shared/src/serial/fixtures.ts.
constexpr char GOLDEN_LIMITS_LINE[] = "L,1,ot=45.0,lo=2.50,sh=30*46";

// Signs `body` with a correct checksum, so a test can target one other rule.
void signLine(char *out, const char *body) {
  const uint8_t sum = protocolChecksum(body, static_cast<uint16_t>(strlen(body)));
  const char hex[] = "0123456789ABCDEF";
  strcpy(out, body);
  const size_t n = strlen(out);
  out[n] = '*';
  out[n + 1] = hex[sum >> 4];
  out[n + 2] = hex[sum & 0x0F];
  out[n + 3] = '\0';
}

bool parse(const char *line, Limits &out) {
  return parseLimitsLine(line, static_cast<uint8_t>(strlen(line)), LIMITS, out);
}

bool parseBody(const char *body) {
  char line[64];
  signLine(line, body);
  Limits out = LIMITS;
  return parse(line, out);
}

}  // namespace

void setUp() {}
void tearDown() {}

void test_applies_the_golden_line_and_keeps_pc_and_dk() {
  Limits out = LIMITS;
  TEST_ASSERT_TRUE(parse(GOLDEN_LIMITS_LINE, out));
  TEST_ASSERT_EQUAL_FLOAT(45.0f, out.overheatC);
  TEST_ASSERT_EQUAL_FLOAT(2.5f, out.lowOutputW);
  TEST_ASSERT_EQUAL_FLOAT(30.0f, out.shadingPct);
  TEST_ASSERT_EQUAL_FLOAT(LIMITS.panelCutV, out.panelCutV);
  TEST_ASSERT_EQUAL_FLOAT(LIMITS.darkPct, out.darkPct);
  TEST_ASSERT_FALSE(sameAdjustableLimits(out, LIMITS));
}

void test_accepts_the_range_edges() {
  TEST_ASSERT_TRUE(parseBody("L,1,ot=30.0,lo=0.50,sh=15"));
  TEST_ASSERT_TRUE(parseBody("L,1,ot=80.0,lo=20.00,sh=54"));
}

void test_ignores_a_bad_checksum_and_leaves_out_alone() {
  Limits out = LIMITS;
  TEST_ASSERT_FALSE(parse("L,1,ot=45.0,lo=2.50,sh=30*47", out));
  TEST_ASSERT_FALSE(parse("L,1,ot=45.0,lo=2.50,sh=30*4", out));
  TEST_ASSERT_FALSE(parse("L,1,ot=45.0,lo=2.50,sh=30", out));
  TEST_ASSERT_EQUAL_FLOAT(LIMITS.overheatC, out.overheatC);
}

void test_ignores_a_missing_unknown_or_repeated_key() {
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,lo=2.50"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,lo=2.50,sh=30,dk=10"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,ot=46.0,sh=30"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,lo=,sh=30"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,lo=2.5x,sh=30"));
}

void test_ignores_out_of_range_values() {
  TEST_ASSERT_FALSE(parseBody("L,1,ot=95.0,lo=2.50,sh=30"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=29.5,lo=2.50,sh=30"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,lo=0.45,sh=30"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,lo=2.50,sh=56"));
  TEST_ASSERT_FALSE(parseBody("L,1,ot=45.0,lo=2.50,sh=14"));
}

void test_ignores_another_type_or_version() {
  TEST_ASSERT_FALSE(parseBody("L,2,ot=45.0,lo=2.50,sh=30"));
  TEST_ASSERT_FALSE(parseBody("C,1,ot=45.0,lo=2.50,sh=30"));
  TEST_ASSERT_FALSE(parseBody("L,,ot=45.0,lo=2.50,sh=30"));
}

void test_record_round_trips() {
  Limits set = LIMITS;
  set.overheatC = 35.0f;
  set.lowOutputW = 2.55f;
  set.shadingPct = 25.0f;
  const LimitRecord record = encodeLimitRecord(set);
  TEST_ASSERT_EQUAL_HEX8(LIMIT_RECORD_MAGIC, record.bytes[0]);
  Limits out = LIMITS;
  TEST_ASSERT_TRUE(decodeLimitRecord(record, LIMITS, out));
  TEST_ASSERT_TRUE(sameAdjustableLimits(set, out));
  TEST_ASSERT_EQUAL_FLOAT(LIMITS.panelCutV, out.panelCutV);
}

void test_boot_ignores_a_bad_record() {
  Limits set = LIMITS;
  set.overheatC = 35.0f;
  Limits out = LIMITS;

  LimitRecord flipped = encodeLimitRecord(set);
  flipped.bytes[3] ^= 0x01;
  TEST_ASSERT_FALSE(decodeLimitRecord(flipped, LIMITS, out));

  LimitRecord blank;
  memset(blank.bytes, 0xFF, sizeof blank.bytes);  // a never written EEPROM
  TEST_ASSERT_FALSE(decodeLimitRecord(blank, LIMITS, out));

  set.overheatC = 200.0f;  // a well formed record with a value out of range
  TEST_ASSERT_FALSE(decodeLimitRecord(encodeLimitRecord(set), LIMITS, out));

  set.overheatC = NAN;
  TEST_ASSERT_FALSE(decodeLimitRecord(encodeLimitRecord(set), LIMITS, out));
  TEST_ASSERT_EQUAL_FLOAT(LIMITS.overheatC, out.overheatC);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_applies_the_golden_line_and_keeps_pc_and_dk);
  RUN_TEST(test_accepts_the_range_edges);
  RUN_TEST(test_ignores_a_bad_checksum_and_leaves_out_alone);
  RUN_TEST(test_ignores_a_missing_unknown_or_repeated_key);
  RUN_TEST(test_ignores_out_of_range_values);
  RUN_TEST(test_ignores_another_type_or_version);
  RUN_TEST(test_record_round_trips);
  RUN_TEST(test_boot_ignores_a_bad_record);
  return UNITY_END();
}
