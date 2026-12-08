// Native Unity tests for the Uno overheat rule and LCD fault text (spec 0005,
// AC-1, AC-2, AC-3; the light rules live in test_light_faults). Run on a PC: `pio test -e native` in firmware/uno.
#include <string.h>
#include <unity.h>

#include "fault_text.h"
#include "faults.h"
#include "limits.h"

namespace {

// Feeds one reading per second from `startMs` and keeps the tracker between steps.
struct Run {
  FaultTracker tracker;
  uint32_t nowMs;
  FaultState last;
};

Run start(uint32_t startMs = 0) { return {FAULT_TRACKER_START, startMs, NO_FAULTS}; }

FaultState feed(Run &run, float tempC, uint32_t stepMs = 1000) {
  const Readings r = {tempC, 12.4f, 0.8f, 78.0f, 12.0f};
  const FaultStep step = stepFaults(run.tracker, r, LIMITS, run.nowMs);
  run.tracker = step.next;
  run.last = step.state;
  run.nowMs += stepMs;
  return step.state;
}

bool overheatOpen(const FaultState &s) { return (s.mask & 1u) != 0; }

}  // namespace

void setUp() {}
void tearDown() {}

// --- AC-1: open rule ---------------------------------------------------------

void test_limit_is_50() { TEST_ASSERT_EQUAL_FLOAT(50.0f, LIMITS.overheatC); }

void test_opens_on_third_reading_with_age_from_first() {
  Run run = start(1000);
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 49.5f)));  // t = 1000
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 50.0f)));  // t = 2000, first at the limit
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 50.5f)));  // t = 3000
  const FaultState s = feed(run, 51.0f);              // t = 4000, third: opens
  TEST_ASSERT_TRUE(overheatOpen(s));
  TEST_ASSERT_EQUAL_UINT8(1, s.mask);
  TEST_ASSERT_EQUAL_UINT8(0, s.flags);
  TEST_ASSERT_EQUAL_UINT32(2000, s.agesMs[0]);
  TEST_ASSERT_EQUAL_UINT32(3000, feed(run, 52.0f).agesMs[0]);  // age keeps counting
}

void test_reading_below_limit_resets_the_count() {
  Run run = start();
  feed(run, 50.0f);
  feed(run, 50.0f);
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 49.5f)));
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 50.0f)));
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 50.0f)));
  const FaultState s = feed(run, 50.0f);
  TEST_ASSERT_TRUE(overheatOpen(s));
  TEST_ASSERT_EQUAL_UINT32(2000, s.agesMs[0]);
}

void test_age_survives_millis_wrap() {
  Run run = start(0xFFFFF000u);  // 4096 ms before the wrap
  feed(run, 55.0f, 3000);
  feed(run, 55.0f, 3000);        // now past the wrap
  const FaultState s = feed(run, 55.0f);
  TEST_ASSERT_TRUE(overheatOpen(s));
  TEST_ASSERT_EQUAL_UINT32(6000, s.agesMs[0]);
}

// --- AC-2: clear rule --------------------------------------------------------

void openAt52(Run &run) {
  feed(run, 52.0f);
  feed(run, 52.0f);
  feed(run, 52.0f);  // opened at run.nowMs - 1000
  TEST_ASSERT_TRUE(overheatOpen(run.last));
}

void test_between_46_and_50_stays_open() {
  Run run = start();
  openAt52(run);
  for (int i = 0; i < 30; i++) TEST_ASSERT_TRUE(overheatOpen(feed(run, 47.0f)));
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 46.0f)));
}

void test_cooling_early_clears_only_at_10_s() {
  Run run = start();
  openAt52(run);  // opened at t = 2000
  // 40 C from 4 s after opening: still open until the 10 s mark.
  feed(run, 52.0f);  // t = 3000
  feed(run, 52.0f);  // t = 4000
  feed(run, 52.0f);  // t = 5000
  for (uint32_t t = 6000; t < 12000; t += 1000) TEST_ASSERT_TRUE(overheatOpen(feed(run, 40.0f)));
  const FaultState s = feed(run, 40.0f);  // t = 12000, 10 s after opening
  TEST_ASSERT_FALSE(overheatOpen(s));
  TEST_ASSERT_EQUAL_UINT8(0, s.mask);
}

void test_reopens_only_after_three_more_readings() {
  Run run = start();
  openAt52(run);
  for (int i = 0; i < 10; i++) feed(run, 44.0f);
  TEST_ASSERT_FALSE(overheatOpen(run.last));
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 51.0f)));
  TEST_ASSERT_FALSE(overheatOpen(feed(run, 51.0f)));
  TEST_ASSERT_TRUE(overheatOpen(feed(run, 51.0f)));
}

// --- AC-3: LCD line 2 --------------------------------------------------------

void expectLine(float tempC, const char *expected) {
  char out[FAULT_TEXT_SIZE];
  memset(out, 'x', sizeof(out));
  const Readings r = {tempC, 12.4f, 0.8f, 78.0f, 12.0f};
  TEST_ASSERT_TRUE(formatFaultLine2(out, FAULT_BIT_OVERHEAT, r, 0));
  TEST_ASSERT_EQUAL_STRING(expected, out);
  TEST_ASSERT_EQUAL_UINT32(16, strlen(out));
  // The text before the padding is at most 15 characters.
  TEST_ASSERT_EQUAL_CHAR(' ', out[15]);
}

void test_lcd_fault_text() {
  expectLine(64.2f, "OVERHEAT 64.2C  ");
  expectLine(-40.0f, "OVERHEAT -40.0C ");
  expectLine(125.0f, "OVERHEAT 125.0C ");
  expectLine(200.0f, "OVERHEAT 125.0C ");  // clamped
  expectLine(50.0f, "OVERHEAT 50.0C  ");
  expectLine(64.25f, "OVERHEAT 64.3C  ");
  expectLine(-0.04f, "OVERHEAT 0.0C   ");
}

void test_lcd_fault_text_false_without_faults() {
  char out[FAULT_TEXT_SIZE] = "unchanged";
  const Readings r = {64.2f, 12.4f, 0.8f, 78.0f, 12.0f};
  TEST_ASSERT_FALSE(formatFaultLine2(out, 0, r, 0));
  TEST_ASSERT_EQUAL_STRING("unchanged", out);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_limit_is_50);
  RUN_TEST(test_opens_on_third_reading_with_age_from_first);
  RUN_TEST(test_reading_below_limit_resets_the_count);
  RUN_TEST(test_age_survives_millis_wrap);
  RUN_TEST(test_between_46_and_50_stays_open);
  RUN_TEST(test_cooling_early_clears_only_at_10_s);
  RUN_TEST(test_reopens_only_after_three_more_readings);
  RUN_TEST(test_lcd_fault_text);
  RUN_TEST(test_lcd_fault_text_false_without_faults);
  return UNITY_END();
}
