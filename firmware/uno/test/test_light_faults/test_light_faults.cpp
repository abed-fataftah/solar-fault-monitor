// Native Unity tests for the light rules (spec 0008): the dark flag, the bright
// gate, shading with its sudden drop check, panel cut and low output, and how
// they share the board with overheat. Run on a PC: `pio test -e native`.
#include <math.h>
#include <unity.h>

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

// A reading with the given light; the panel healthy unless told otherwise.
Readings at(float lightPct, float voltageV = 12.4f, float currentA = 0.8f, float tempC = 31.0f) {
  return {tempC, voltageV, currentA, lightPct, 12.0f};
}

FaultState feed(Run &run, const Readings &r, uint32_t stepMs = 1000) {
  const FaultStep step = stepFaults(run.tracker, r, LIMITS, run.nowMs);
  run.tracker = step.next;
  run.last = step.state;
  run.nowMs += stepMs;
  return step.state;
}

void feedMany(Run &run, const Readings &r, int count) {
  for (int i = 0; i < count; i++) feed(run, r);
}

bool has(const FaultState &s, uint8_t bit) { return (s.mask & bit) != 0; }
bool isDark(const FaultState &s) { return (s.flags & FLAG_BIT_DARK) != 0; }

const float NOT_A_NUMBER = nanf("");

// Bright for 5 s from t = 0, then a sheet: shading opens at t = 7000.
void openShading(Run &run) {
  feedMany(run, at(80), 5);
  feed(run, at(22));
  feed(run, at(22));
  TEST_ASSERT_TRUE(has(feed(run, at(22)), FAULT_BIT_SHADING));
}

// Bright with no panel voltage: panel cut opens on the 3rd reading.
void openPanelCut(Run &run) {
  feed(run, at(80, 0.0f, 0.0f));
  feed(run, at(80, 0.0f, 0.0f));
  TEST_ASSERT_TRUE(has(feed(run, at(80, 0.0f, 0.0f)), FAULT_BIT_PANEL_CUT));
}

// Bright with weak output (6 V x 0.2 A = 1.2 W): low output opens on the 3rd reading.
void openLowOutput(Run &run) {
  feed(run, at(80, 6.0f, 0.2f));
  feed(run, at(80, 6.0f, 0.2f));
  TEST_ASSERT_TRUE(has(feed(run, at(80, 6.0f, 0.2f)), FAULT_BIT_LOW_OUTPUT));
}

}  // namespace

void setUp() {}
void tearDown() {}

// --- AC-1: dark flag ---------------------------------------------------------

void test_dark_turns_on_at_third_reading() {
  Run run = start();
  feed(run, at(80));
  TEST_ASSERT_FALSE(isDark(feed(run, at(4))));
  TEST_ASSERT_FALSE(isDark(feed(run, at(10))));  // at dk counts
  const FaultState s = feed(run, at(4));
  TEST_ASSERT_TRUE(isDark(s));
  TEST_ASSERT_EQUAL_UINT8(FLAG_BIT_DARK, s.flags);
  TEST_ASSERT_EQUAL_UINT8(0, s.mask);  // night is never a fault
}

void test_dark_count_resets_above_dk() {
  Run run = start();
  feed(run, at(4));
  feed(run, at(4));
  TEST_ASSERT_FALSE(isDark(feed(run, at(11))));
  TEST_ASSERT_FALSE(isDark(feed(run, at(4))));
  TEST_ASSERT_FALSE(isDark(feed(run, at(4))));
  TEST_ASSERT_TRUE(isDark(feed(run, at(4))));
}

void test_dark_turns_off_at_third_reading_at_dk_plus_5() {
  Run run = start();
  feedMany(run, at(4), 3);
  TEST_ASSERT_TRUE(isDark(run.last));
  TEST_ASSERT_TRUE(isDark(feed(run, at(15))));
  TEST_ASSERT_TRUE(isDark(feed(run, at(15))));
  TEST_ASSERT_TRUE(isDark(feed(run, at(14))));  // between dk and dk + 5: resets
  TEST_ASSERT_TRUE(isDark(feed(run, at(80))));
  TEST_ASSERT_TRUE(isDark(feed(run, at(80))));
  TEST_ASSERT_FALSE(isDark(feed(run, at(80))));
}

// --- AC-2: shading opens -----------------------------------------------------

void test_shading_opens_on_third_reading_with_age_from_first() {
  Run run = start();
  feedMany(run, at(80), 5);                                 // t = 0 to 4000
  TEST_ASSERT_FALSE(has(feed(run, at(22)), FAULT_BIT_SHADING));  // t = 5000
  TEST_ASSERT_FALSE(has(feed(run, at(22)), FAULT_BIT_SHADING));  // t = 6000
  const FaultState s = feed(run, at(22));                   // t = 7000
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_SHADING, s.mask);
  TEST_ASSERT_EQUAL_UINT8(0, s.flags);
  TEST_ASSERT_EQUAL_UINT32(2000, s.agesMs[FAULT_INDEX_SHADING]);
  TEST_ASSERT_EQUAL_UINT32(3000, feed(run, at(22)).agesMs[FAULT_INDEX_SHADING]);
}

void test_shading_opens_at_sh_and_not_at_dk() {
  Run run = start();
  feed(run, at(80));
  feed(run, at(30));
  feed(run, at(11));
  TEST_ASSERT_TRUE(has(feed(run, at(30)), FAULT_BIT_SHADING));

  Run edge = start();
  feed(edge, at(80));
  feed(edge, at(22));
  feed(edge, at(22));
  TEST_ASSERT_FALSE(has(feed(edge, at(10)), FAULT_BIT_SHADING));  // at dk: out of the band
}

void test_shading_count_resets_outside_the_band() {
  Run run = start();
  feed(run, at(80));
  feed(run, at(22));
  feed(run, at(22));
  TEST_ASSERT_FALSE(has(feed(run, at(31)), FAULT_BIT_SHADING));
  TEST_ASSERT_FALSE(has(feed(run, at(22)), FAULT_BIT_SHADING));
  TEST_ASSERT_FALSE(has(feed(run, at(22)), FAULT_BIT_SHADING));
  TEST_ASSERT_TRUE(has(feed(run, at(22)), FAULT_BIT_SHADING));
}

// --- AC-3: never for night, a slow dusk or a dim room ------------------------

void test_cup_is_night_not_shading() {
  Run run = start();
  feedMany(run, at(80), 3);
  for (int i = 0; i < 20; i++) TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(4)).mask);
  TEST_ASSERT_TRUE(isDark(run.last));
  TEST_ASSERT_EQUAL_UINT8(0, run.tracker.shading.count);
}

void test_slow_dusk_never_shading() {
  Run run = start();
  for (int light = 80; light >= 0; light--) {
    TEST_ASSERT_FALSE(has(feed(run, at(static_cast<float>(light))), FAULT_BIT_SHADING));
  }
  TEST_ASSERT_TRUE(isDark(run.last));
}

void test_dim_boot_never_shading() {
  Run run = start();
  for (int i = 0; i < 30; i++) TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(25)).mask);
}

void test_drop_within_10_s_of_bright_counts() {
  Run run = start();
  feed(run, at(80));         // t = 0, last bright
  feedMany(run, at(50), 9);  // t = 1000 to 9000, dim but not shaded
  feed(run, at(22));         // t = 10000, exactly 10 s after the last bright
  feed(run, at(22));
  TEST_ASSERT_TRUE(has(feed(run, at(22)), FAULT_BIT_SHADING));
}

void test_drop_later_than_10_s_never_counts() {
  Run run = start();
  feed(run, at(80));          // t = 0, last bright
  feedMany(run, at(50), 10);  // t = 1000 to 10000
  for (int i = 0; i < 20; i++) TEST_ASSERT_FALSE(has(feed(run, at(22)), FAULT_BIT_SHADING));
}

// --- AC-4: shading clears ----------------------------------------------------

void test_shading_clears_at_sh_plus_5_after_10_s() {
  Run run = start();
  openShading(run);  // opened at t = 7000
  for (int i = 0; i < 9; i++) TEST_ASSERT_TRUE(has(feed(run, at(40)), FAULT_BIT_SHADING));
  TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(40)).mask);  // t = 17000
}

void test_shading_between_sh_and_sh_plus_5_stays_open() {
  Run run = start();
  openShading(run);
  for (int i = 0; i < 30; i++) TEST_ASSERT_TRUE(has(feed(run, at(34)), FAULT_BIT_SHADING));
  TEST_ASSERT_FALSE(has(feed(run, at(35)), FAULT_BIT_SHADING));
}

void test_shading_clears_when_dark_turns_on() {
  Run run = start();
  openShading(run);  // t = 7000
  feedMany(run, at(22), 8);  // t = 8000 to 15000
  feed(run, at(4));
  feed(run, at(4));
  const FaultState s = feed(run, at(4));  // t = 18000, dark on
  TEST_ASSERT_TRUE(isDark(s));
  TEST_ASSERT_EQUAL_UINT8(0, s.mask);
}

// --- AC-5: panel cut ---------------------------------------------------------

void test_panel_cut_opens_on_third_bright_reading() {
  Run run = start(1000);
  feed(run, at(80));
  feed(run, at(80, 0.0f, 0.0f));
  feed(run, at(80, 1.0f, 0.0f));  // at pc counts
  const FaultState s = feed(run, at(80, 0.0f, 0.0f));
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_PANEL_CUT, s.mask);  // never low output too
  TEST_ASSERT_EQUAL_UINT32(2000, s.agesMs[FAULT_INDEX_PANEL_CUT]);
}

void test_panel_cut_clears_at_pc_plus_half() {
  Run run = start();
  openPanelCut(run);
  for (int i = 0; i < 20; i++) TEST_ASSERT_TRUE(has(feed(run, at(80, 1.4f, 0.0f)), FAULT_BIT_PANEL_CUT));
  TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(80, 1.5f, 0.3f)).mask);
}

void test_panel_cut_stays_when_light_leaves_bright() {
  Run run = start();
  openPanelCut(run);
  for (int i = 0; i < 20; i++) TEST_ASSERT_TRUE(has(feed(run, at(40, 0.0f, 0.0f)), FAULT_BIT_PANEL_CUT));
}

// --- AC-6: low output --------------------------------------------------------

void test_low_output_opens_on_third_bright_reading() {
  Run run = start();
  feed(run, at(80, 6.0f, 0.2f));
  feed(run, at(80, 6.0f, 0.2f));
  const FaultState s = feed(run, at(80, 6.0f, 0.2f));
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_LOW_OUTPUT, s.mask);
  TEST_ASSERT_EQUAL_UINT32(2000, s.agesMs[FAULT_INDEX_LOW_OUTPUT]);
}

void test_low_output_clears_at_lo_times_1_2() {
  Run run = start();
  openLowOutput(run);
  // 6 V x 0.49 A = 2.94 W: above lo but below lo x 1.2, stays open.
  for (int i = 0; i < 20; i++) TEST_ASSERT_TRUE(has(feed(run, at(80, 6.0f, 0.49f)), FAULT_BIT_LOW_OUTPUT));
  TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(80, 6.0f, 0.6f)).mask);  // 3.6 W
}

void test_cut_cable_never_opens_low_output() {
  Run run = start();
  for (int i = 0; i < 30; i++) TEST_ASSERT_FALSE(has(feed(run, at(80, 0.5f, 0.0f)), FAULT_BIT_LOW_OUTPUT));
  TEST_ASSERT_TRUE(has(run.last, FAULT_BIT_PANEL_CUT));
}

void test_cut_wins_over_low_output() {
  Run run = start();
  openLowOutput(run);  // opened at t = 2000
  feed(run, at(80, 0.0f, 0.0f));
  feed(run, at(80, 0.0f, 0.0f));
  // The cut opens at t = 5000; low output waits for its 10 s mark.
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_PANEL_CUT | FAULT_BIT_LOW_OUTPUT, feed(run, at(80, 0.0f, 0.0f)).mask);
  for (uint32_t t = 6000; t < 12000; t += 1000) {
    TEST_ASSERT_TRUE(has(feed(run, at(80, 0.0f, 0.0f)), FAULT_BIT_LOW_OUTPUT));
  }
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_PANEL_CUT, feed(run, at(80, 0.0f, 0.0f)).mask);  // t = 12000
  // Above pc but under the cut's clear level: weak output never reopens low output.
  for (int i = 0; i < 20; i++) {
    TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_PANEL_CUT, feed(run, at(80, 1.2f, 0.2f)).mask);
  }
}

void test_shade_wins_over_low_output() {
  Run run = start();
  openLowOutput(run);  // opened at t = 2000, last bright t = 2000
  feed(run, at(22, 6.0f, 0.2f));
  feed(run, at(22, 6.0f, 0.2f));
  const FaultState both = feed(run, at(22, 6.0f, 0.2f));  // t = 5000
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_SHADING | FAULT_BIT_LOW_OUTPUT, both.mask);
  for (uint32_t t = 6000; t < 12000; t += 1000) {
    TEST_ASSERT_TRUE(has(feed(run, at(22, 6.0f, 0.2f)), FAULT_BIT_LOW_OUTPUT));
  }
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_SHADING, feed(run, at(22, 6.0f, 0.2f)).mask);  // t = 12000
}

// --- AC-7: bright gate -------------------------------------------------------

void test_dim_room_never_cut_or_low_output() {
  Run run = start();
  for (int i = 0; i < 30; i++) TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(50, 0.0f, 0.0f)).mask);
  for (int i = 0; i < 30; i++) TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(59, 6.0f, 0.2f)).mask);
  feed(run, at(60, 6.0f, 0.2f));  // at BRIGHT_PCT is bright
  feed(run, at(60, 6.0f, 0.2f));
  TEST_ASSERT_TRUE(has(feed(run, at(60, 6.0f, 0.2f)), FAULT_BIT_LOW_OUTPUT));
}

void test_bright_gap_resets_the_count() {
  Run run = start();
  feed(run, at(80, 0.0f, 0.0f));
  feed(run, at(80, 0.0f, 0.0f));
  feed(run, at(59, 0.0f, 0.0f));
  feed(run, at(80, 0.0f, 0.0f));
  TEST_ASSERT_FALSE(has(feed(run, at(80, 0.0f, 0.0f)), FAULT_BIT_PANEL_CUT));
  TEST_ASSERT_TRUE(has(feed(run, at(80, 0.0f, 0.0f)), FAULT_BIT_PANEL_CUT));
}

// --- Night clears the light faults, never overheat (AC-4 to AC-6, AC-8) ------

void test_night_clears_panel_cut() {
  Run run = start();
  openPanelCut(run);  // t = 2000
  feedMany(run, at(4, 0.0f, 0.0f), 2);
  TEST_ASSERT_TRUE(has(feed(run, at(4, 0.0f, 0.0f)), FAULT_BIT_PANEL_CUT));  // dark on at t = 5000, < 10 s
  feedMany(run, at(4, 0.0f, 0.0f), 6);  // t = 6000 to 11000
  const FaultState s = feed(run, at(4, 0.0f, 0.0f));  // t = 12000
  TEST_ASSERT_EQUAL_UINT8(0, s.mask);
  TEST_ASSERT_TRUE(isDark(s));
}

void test_night_clears_low_output() {
  Run run = start();
  openLowOutput(run);  // t = 2000
  feedMany(run, at(4, 6.0f, 0.2f), 9);
  TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(4, 6.0f, 0.2f)).mask);  // t = 12000
}

void test_night_keeps_overheat() {
  Run run = start();
  feed(run, at(80, 12.4f, 0.8f, 55.0f));
  feed(run, at(22, 12.4f, 0.8f, 55.0f));
  feed(run, at(22, 12.4f, 0.8f, 55.0f));
  feed(run, at(22, 12.4f, 0.8f, 55.0f));
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_OVERHEAT | FAULT_BIT_SHADING, run.last.mask);
  feedMany(run, at(4, 12.4f, 0.8f, 55.0f), 30);
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_OVERHEAT, run.last.mask);
  TEST_ASSERT_TRUE(isDark(run.last));
}

void test_overheat_opens_at_night() {
  Run run = start();
  feedMany(run, at(2), 3);
  feed(run, at(2, 12.4f, 0.8f, 55.0f));
  feed(run, at(2, 12.4f, 0.8f, 55.0f));
  const FaultState s = feed(run, at(2, 12.4f, 0.8f, 55.0f));
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_OVERHEAT, s.mask);
  TEST_ASSERT_EQUAL_UINT8(FLAG_BIT_DARK, s.flags);
}

// --- AC-8: mixed state, NaN, millis() wrap -----------------------------------

void test_mixed_ages_in_their_own_slots() {
  Run run = start();
  feed(run, at(80, 12.4f, 0.8f, 55.0f));  // t = 0, overheat count 1
  feed(run, at(80, 12.4f, 0.8f, 55.0f));  // t = 1000
  feed(run, at(22, 12.4f, 0.8f, 55.0f));  // t = 2000, overheat opens, shading count 1
  feed(run, at(22, 12.4f, 0.8f, 55.0f));
  const FaultState s = feed(run, at(22, 12.4f, 0.8f, 55.0f));  // t = 4000, shading opens
  TEST_ASSERT_EQUAL_UINT8(FAULT_BIT_OVERHEAT | FAULT_BIT_SHADING, s.mask);
  TEST_ASSERT_EQUAL_UINT32(4000, s.agesMs[FAULT_INDEX_OVERHEAT]);
  TEST_ASSERT_EQUAL_UINT32(2000, s.agesMs[FAULT_INDEX_SHADING]);
  TEST_ASSERT_EQUAL_UINT32(0, s.agesMs[FAULT_INDEX_LOW_OUTPUT]);
  TEST_ASSERT_EQUAL_UINT32(0, s.agesMs[FAULT_INDEX_PANEL_CUT]);
}

void test_nan_light_never_opens_or_flips_dark() {
  Run run = start();
  feed(run, at(80));
  for (int i = 0; i < 20; i++) {
    const FaultState s = feed(run, at(NOT_A_NUMBER, 0.0f, 0.0f));
    TEST_ASSERT_EQUAL_UINT8(0, s.mask);
    TEST_ASSERT_EQUAL_UINT8(0, s.flags);
  }
}

void test_nan_light_resets_the_shading_count() {
  Run run = start();
  feed(run, at(80));
  feed(run, at(22));
  feed(run, at(22));
  TEST_ASSERT_FALSE(has(feed(run, at(NOT_A_NUMBER)), FAULT_BIT_SHADING));
  TEST_ASSERT_FALSE(has(feed(run, at(22)), FAULT_BIT_SHADING));
}

void test_nan_never_clears() {
  Run shaded = start();
  openShading(shaded);
  for (int i = 0; i < 30; i++) TEST_ASSERT_TRUE(has(feed(shaded, at(NOT_A_NUMBER)), FAULT_BIT_SHADING));

  Run cut = start();
  openPanelCut(cut);
  for (int i = 0; i < 30; i++) {
    TEST_ASSERT_TRUE(has(feed(cut, at(80, NOT_A_NUMBER, 0.0f)), FAULT_BIT_PANEL_CUT));
  }

  Run low = start();
  openLowOutput(low);
  for (int i = 0; i < 30; i++) {
    TEST_ASSERT_TRUE(has(feed(low, at(80, 6.0f, NOT_A_NUMBER)), FAULT_BIT_LOW_OUTPUT));
  }
}

void test_nan_voltage_never_opens() {
  Run run = start();
  for (int i = 0; i < 20; i++) TEST_ASSERT_EQUAL_UINT8(0, feed(run, at(80, NOT_A_NUMBER, 0.2f)).mask);
}

void test_shading_age_survives_millis_wrap() {
  Run run = start(0xFFFFF000u);  // 4096 ms before the wrap
  feed(run, at(80));
  feed(run, at(22), 3000);
  feed(run, at(22));  // now past the wrap
  const FaultState s = feed(run, at(22));
  TEST_ASSERT_TRUE(has(s, FAULT_BIT_SHADING));
  TEST_ASSERT_EQUAL_UINT32(4000, s.agesMs[FAULT_INDEX_SHADING]);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_dark_turns_on_at_third_reading);
  RUN_TEST(test_dark_count_resets_above_dk);
  RUN_TEST(test_dark_turns_off_at_third_reading_at_dk_plus_5);
  RUN_TEST(test_shading_opens_on_third_reading_with_age_from_first);
  RUN_TEST(test_shading_opens_at_sh_and_not_at_dk);
  RUN_TEST(test_shading_count_resets_outside_the_band);
  RUN_TEST(test_cup_is_night_not_shading);
  RUN_TEST(test_slow_dusk_never_shading);
  RUN_TEST(test_dim_boot_never_shading);
  RUN_TEST(test_drop_within_10_s_of_bright_counts);
  RUN_TEST(test_drop_later_than_10_s_never_counts);
  RUN_TEST(test_shading_clears_at_sh_plus_5_after_10_s);
  RUN_TEST(test_shading_between_sh_and_sh_plus_5_stays_open);
  RUN_TEST(test_shading_clears_when_dark_turns_on);
  RUN_TEST(test_panel_cut_opens_on_third_bright_reading);
  RUN_TEST(test_panel_cut_clears_at_pc_plus_half);
  RUN_TEST(test_panel_cut_stays_when_light_leaves_bright);
  RUN_TEST(test_low_output_opens_on_third_bright_reading);
  RUN_TEST(test_low_output_clears_at_lo_times_1_2);
  RUN_TEST(test_cut_cable_never_opens_low_output);
  RUN_TEST(test_cut_wins_over_low_output);
  RUN_TEST(test_shade_wins_over_low_output);
  RUN_TEST(test_dim_room_never_cut_or_low_output);
  RUN_TEST(test_bright_gap_resets_the_count);
  RUN_TEST(test_night_clears_panel_cut);
  RUN_TEST(test_night_clears_low_output);
  RUN_TEST(test_night_keeps_overheat);
  RUN_TEST(test_overheat_opens_at_night);
  RUN_TEST(test_mixed_ages_in_their_own_slots);
  RUN_TEST(test_nan_light_never_opens_or_flips_dark);
  RUN_TEST(test_nan_light_resets_the_shading_count);
  RUN_TEST(test_nan_never_clears);
  RUN_TEST(test_nan_voltage_never_opens);
  RUN_TEST(test_shading_age_survives_millis_wrap);
  return UNITY_END();
}
