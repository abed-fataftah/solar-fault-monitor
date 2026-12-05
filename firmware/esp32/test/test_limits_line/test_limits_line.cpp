// The ESP32 downlink on a PC (spec 0014, AC-6): the post answer's `limits`
// becomes exactly GOLDEN_LIMITS_LINE (packages/shared/src/serial/fixtures.ts).
#include <string.h>
#include <unity.h>

#include "limits_line.h"

namespace {

constexpr char GOLDEN_LIMITS_LINE[] = "L,1,ot=45.0,lo=2.50,sh=30*46";

DownLimits parse(const char *body) { return parseDownLimits(body, strlen(body)); }

}  // namespace

void setUp() {}
void tearDown() {}

void test_builds_the_golden_line() {
  const DownLimits limits = parse("{\"ok\":true,\"duplicate\":false,\"limits\":{\"ot\":45,\"lo\":2.5,\"sh\":30}}");
  TEST_ASSERT_TRUE(limits.valid);
  char line[LIMITS_LINE_SIZE];
  const size_t length = buildLimitsLine(line, sizeof line, limits);
  TEST_ASSERT_EQUAL_STRING(GOLDEN_LIMITS_LINE, line);
  TEST_ASSERT_EQUAL(strlen(GOLDEN_LIMITS_LINE), length);
}

void test_keeps_two_decimals_for_low_output() {
  char line[LIMITS_LINE_SIZE];
  buildLimitsLine(line, sizeof line, parse("{\"limits\":{\"ot\":35,\"lo\":2.55,\"sh\":30}}"));
  TEST_ASSERT_EQUAL_STRING("L,1,ot=35.0,lo=2.55,sh=30*44", line);
}

void test_sends_nothing_without_all_three() {
  TEST_ASSERT_FALSE(parse("{\"ok\":true,\"duplicate\":false}").valid);
  TEST_ASSERT_FALSE(parse("{\"limits\":{\"ot\":45,\"lo\":2.5}}").valid);
  TEST_ASSERT_FALSE(parse("{\"limits\":{\"ot\":45,\"lo\":\"x\",\"sh\":30}}").valid);
  TEST_ASSERT_FALSE(parse("not json").valid);
  TEST_ASSERT_FALSE(parseDownLimits("", 0).valid);
  char line[LIMITS_LINE_SIZE];
  TEST_ASSERT_EQUAL(0, buildLimitsLine(line, sizeof line, NO_DOWN_LIMITS));
}

void test_ignores_a_body_over_256_bytes() {
  char body[300];
  memset(body, ' ', sizeof body);
  const char json[] = "{\"limits\":{\"ot\":45,\"lo\":2.5,\"sh\":30}}";
  memcpy(body, json, sizeof json - 1);
  body[sizeof body - 1] = '\0';
  TEST_ASSERT_FALSE(parseDownLimits(body, strlen(body)).valid);
  TEST_ASSERT_TRUE(parseDownLimits(body, sizeof json - 1).valid);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_builds_the_golden_line);
  RUN_TEST(test_keeps_two_decimals_for_low_output);
  RUN_TEST(test_sends_nothing_without_all_three);
  RUN_TEST(test_ignores_a_body_over_256_bytes);
  return UNITY_END();
}
