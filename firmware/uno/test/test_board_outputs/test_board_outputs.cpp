// Native Unity tests for the board outputs of spec 0008: LCD line 2 (AC-9)
// and the buzzer on critical faults only (AC-10). Run: `pio test -e native`.
#include <math.h>
#include <string.h>
#include <unity.h>

#include "buzzer.h"
#include "fault_text.h"
#include "faults.h"

namespace {

const float NOT_A_NUMBER = nanf("");

Readings values(float tempC, float voltageV, float currentA, float lightPct) {
  return {tempC, voltageV, currentA, lightPct, 12.0f};
}

void expectFault(uint8_t mask, const Readings &r, uint32_t nowMs, const char *expected) {
  char out[FAULT_TEXT_SIZE];
  memset(out, 'x', sizeof(out));
  TEST_ASSERT_TRUE(formatFaultLine2(out, mask, r, nowMs));
  TEST_ASSERT_EQUAL_STRING(expected, out);
  TEST_ASSERT_EQUAL_UINT32(16, strlen(out));
}

void expectNight(const Readings &r, const char *expected) {
  char out[FAULT_TEXT_SIZE];
  memset(out, 'x', sizeof(out));
  formatNightLine2(out, r);
  TEST_ASSERT_EQUAL_STRING(expected, out);
  TEST_ASSERT_EQUAL_UINT32(16, strlen(out));
}

}  // namespace

void setUp() {}
void tearDown() {}

// --- AC-9: LCD line 2 --------------------------------------------------------

void test_each_fault_text() {
  const Readings r = values(64.2f, 0.12f, 0.0f, 22.0f);
  expectFault(FAULT_BIT_PANEL_CUT, r, 0, "PANEL CUT 0.12V ");
  expectFault(FAULT_BIT_OVERHEAT, r, 0, "OVERHEAT 64.2C  ");
  expectFault(FAULT_BIT_LOW_OUTPUT, values(31.0f, 6.0f, 0.2f, 80.0f), 0, "LOW OUT 1.20W   ");
  expectFault(FAULT_BIT_SHADING, r, 0, "SHADED 22%      ");
}

void test_widest_values_fit_16() {
  expectFault(FAULT_BIT_PANEL_CUT, values(31.0f, 30.0f, 0.0f, 80.0f), 0, "PANEL CUT 30.00V");
  expectFault(FAULT_BIT_PANEL_CUT, values(31.0f, 45.0f, 0.0f, 80.0f), 0, "PANEL CUT 30.00V");
  expectFault(FAULT_BIT_LOW_OUTPUT, values(31.0f, 30.0f, 10.0f, 80.0f), 0, "LOW OUT 300.00W ");
  expectFault(FAULT_BIT_LOW_OUTPUT, values(31.0f, 30.0f, 20.0f, 80.0f), 0, "LOW OUT 300.00W ");
  expectFault(FAULT_BIT_SHADING, values(31.0f, 0.0f, 0.0f, 100.0f), 0, "SHADED 100%     ");
}

void test_shading_light_rounds_to_whole() {
  expectFault(FAULT_BIT_SHADING, values(31.0f, 9.0f, 0.6f, 22.4f), 0, "SHADED 22%      ");
  expectFault(FAULT_BIT_SHADING, values(31.0f, 9.0f, 0.6f, 22.5f), 0, "SHADED 23%      ");
}

void test_nan_prints_dashes() {
  const Readings r = values(NOT_A_NUMBER, NOT_A_NUMBER, 0.5f, NOT_A_NUMBER);
  expectFault(FAULT_BIT_PANEL_CUT, r, 0, "PANEL CUT --V   ");
  expectFault(FAULT_BIT_OVERHEAT, r, 0, "OVERHEAT --C    ");
  expectFault(FAULT_BIT_LOW_OUTPUT, r, 0, "LOW OUT --W     ");
  expectFault(FAULT_BIT_SHADING, r, 0, "SHADED --%      ");
  expectNight(r, "NIGHT L--%      ");
}

void test_two_faults_take_turns_every_2_s() {
  const uint8_t mask = FAULT_BIT_OVERHEAT | FAULT_BIT_SHADING;
  const Readings r = values(64.2f, 12.4f, 0.8f, 22.0f);
  expectFault(mask, r, 0, "OVERHEAT 64.2C  ");
  expectFault(mask, r, 1999, "OVERHEAT 64.2C  ");
  expectFault(mask, r, 2000, "SHADED 22%      ");
  expectFault(mask, r, 4000, "OVERHEAT 64.2C  ");
}

void test_all_faults_in_severity_order() {
  const uint8_t mask = FAULT_MASK_VALID;
  const Readings r = values(64.2f, 6.0f, 0.2f, 22.0f);
  expectFault(mask, r, 0, "PANEL CUT 6.00V ");
  expectFault(mask, r, 2000, "OVERHEAT 64.2C  ");
  expectFault(mask, r, 4000, "LOW OUT 1.20W   ");
  expectFault(mask, r, 6000, "SHADED 22%      ");
  expectFault(mask, r, 8000, "PANEL CUT 6.00V ");
}

void test_no_fault_writes_nothing() {
  char out[FAULT_TEXT_SIZE] = "unchanged";
  TEST_ASSERT_FALSE(formatFaultLine2(out, 0, values(31.0f, 12.4f, 0.8f, 4.0f), 0));
  TEST_ASSERT_EQUAL_STRING("unchanged", out);
}

void test_night_line() {
  expectNight(values(31.0f, 0.0f, 0.0f, 4.0f), "NIGHT L4%       ");
  expectNight(values(31.0f, 0.0f, 0.0f, 0.0f), "NIGHT L0%       ");
}

// --- AC-10: buzzer on critical faults only -----------------------------------

void test_shading_and_low_output_open_silently() {
  TEST_ASSERT_FALSE(buzzerNext(BUZZER_IDLE, 0, FAULT_BIT_SHADING, 1000).active);
  TEST_ASSERT_FALSE(buzzerNext(BUZZER_IDLE, 0, FAULT_BIT_LOW_OUTPUT, 1000).active);
  TEST_ASSERT_FALSE(
      buzzerNext(BUZZER_IDLE, FAULT_BIT_SHADING, FAULT_BIT_SHADING | FAULT_BIT_LOW_OUTPUT, 1000).active);
}

void test_panel_cut_and_overheat_beep() {
  const BuzzerState cut = buzzerNext(BUZZER_IDLE, 0, FAULT_BIT_PANEL_CUT, 1000);
  TEST_ASSERT_TRUE(cut.active);
  TEST_ASSERT_EQUAL_UINT32(1000, cut.startMs);
  TEST_ASSERT_TRUE(buzzerIsOn(cut, 1000));
  TEST_ASSERT_TRUE(buzzerNext(BUZZER_IDLE, 0, FAULT_BIT_OVERHEAT, 1000).active);
  TEST_ASSERT_TRUE(
      buzzerNext(BUZZER_IDLE, FAULT_BIT_LOW_OUTPUT, FAULT_BIT_LOW_OUTPUT | FAULT_BIT_PANEL_CUT, 1000).active);
}

void test_overheat_with_shading_on_the_same_reading_beeps() {
  TEST_ASSERT_TRUE(buzzerNext(BUZZER_IDLE, 0, FAULT_BIT_OVERHEAT | FAULT_BIT_SHADING, 1000).active);
}

void test_pattern_ends_after_three_beeps() {
  const BuzzerState s = buzzerNext(BUZZER_IDLE, 0, FAULT_BIT_OVERHEAT, 0);
  TEST_ASSERT_FALSE(buzzerIsOn(s, 150));
  TEST_ASSERT_TRUE(buzzerIsOn(s, 300));
  TEST_ASSERT_FALSE(buzzerIsOn(s, 900));
  TEST_ASSERT_FALSE(buzzerNext(s, FAULT_BIT_OVERHEAT, FAULT_BIT_OVERHEAT, 900).active);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_each_fault_text);
  RUN_TEST(test_widest_values_fit_16);
  RUN_TEST(test_shading_light_rounds_to_whole);
  RUN_TEST(test_nan_prints_dashes);
  RUN_TEST(test_two_faults_take_turns_every_2_s);
  RUN_TEST(test_all_faults_in_severity_order);
  RUN_TEST(test_no_fault_writes_nothing);
  RUN_TEST(test_night_line);
  RUN_TEST(test_shading_and_low_output_open_silently);
  RUN_TEST(test_panel_cut_and_overheat_beep);
  RUN_TEST(test_overheat_with_shading_on_the_same_reading_beeps);
  RUN_TEST(test_pattern_ends_after_three_beeps);
  return UNITY_END();
}
