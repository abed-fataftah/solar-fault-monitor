// Native Unity tests for the demo fault button (spec 0009): the debounced
// button, the demo state machine, the sent state with its handover, the LCD
// demo line and the click. Run on a PC: `pio test -e native`.
#include <string.h>
#include <unity.h>

#include "buzzer.h"
#include "demo.h"
#include "fault_text.h"
#include "faults.h"

namespace {

// --- Button harness ----------------------------------------------------------

struct Button {
  ButtonState state;
  uint32_t nowMs;
};

// Holds the raw level for `forMs`, polling every 1 ms (like a busy loop()).
// Returns the events seen, in order, packed as short = 'S', long = 'L'.
void hold(Button &b, bool raw, uint32_t forMs, char *events) {
  size_t n = strlen(events);
  for (uint32_t i = 0; i < forMs; i++) {
    const ButtonStep step = buttonNext(b.state, raw, b.nowMs);
    b.state = step.next;
    if (step.event == BUTTON_SHORT) events[n++] = 'S';
    if (step.event == BUTTON_LONG) events[n++] = 'L';
    b.nowMs++;
  }
  events[n] = '\0';
}

// --- Demo harness ------------------------------------------------------------

// One reading per call, as `main.cpp` does it: demoOnReading, demoSent,
// demoAfterSend, keeping the previous sent mask.
struct Sim {
  DemoState demo;
  uint8_t previousSentMask;
  bool dark;  // the last reading's real dark flag
};

Sim start() { return {DEMO_START, 0, false}; }

FaultState realState(uint8_t mask = 0, bool dark = false, uint32_t ageMs = 0) {
  FaultState s = NO_FAULTS;
  s.mask = mask;
  s.flags = dark ? FLAG_BIT_DARK : 0;
  for (uint8_t i = 0; i < FAULT_BIT_COUNT; i++) {
    if ((mask & (1u << i)) != 0) s.agesMs[i] = ageMs;
  }
  return s;
}

FaultState reading(Sim &sim, uint32_t nowMs, const FaultState &real = NO_FAULTS) {
  sim.dark = (real.flags & FLAG_BIT_DARK) != 0;
  sim.demo = demoOnReading(sim.demo, sim.dark, nowMs);
  const FaultState sent = demoSent(real, sim.demo, sim.previousSentMask, nowMs);
  sim.previousSentMask = sent.mask;
  sim.demo = demoAfterSend(sim.demo, sent.mask, nowMs);
  return sent;
}

bool press(Sim &sim, ButtonEvent event, uint32_t nowMs) {
  const DemoPress p = demoOnPress(sim.demo, event, sim.dark, nowMs);
  sim.demo = p.next;
  return p.accepted;
}

bool isDemo(const FaultState &s) { return (s.flags & FLAG_BIT_DEMO) != 0; }
bool isDark(const FaultState &s) { return (s.flags & FLAG_BIT_DARK) != 0; }

void expectDemo(const FaultState &s, uint8_t bit, uint32_t ageMs) {
  TEST_ASSERT_TRUE(isDemo(s));
  TEST_ASSERT_EQUAL_HEX8(bit, s.mask);
  for (uint8_t i = 0; i < FAULT_BIT_COUNT; i++) {
    TEST_ASSERT_EQUAL_UINT32((bit & (1u << i)) != 0 ? ageMs : 0, s.agesMs[i]);
  }
}

// Short press at 500, first demo reading at 1000: overheat held from 11000.
Sim enterDemo() {
  Sim sim = start();
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 500));
  expectDemo(reading(sim, 1000), FAULT_BIT_OVERHEAT, 500);
  return sim;
}

// Readings every second from `fromMs` to `toMs` inclusive; each one must carry
// only `bit` with the demo flag.
void readDemo(Sim &sim, uint32_t fromMs, uint32_t toMs, uint8_t bit) {
  for (uint32_t t = fromMs; t <= toMs; t += 1000) {
    const FaultState s = reading(sim, t);
    TEST_ASSERT_TRUE(isDemo(s));
    TEST_ASSERT_EQUAL_HEX8(bit, s.mask);
  }
}

void expectLine2(const DemoState &demo, const char *expected) {
  char out[FAULT_TEXT_SIZE];
  memset(out, 'x', sizeof(out));
  TEST_ASSERT_TRUE(formatDemoLine2(out, demo));
  TEST_ASSERT_EQUAL_STRING(expected, out);
  TEST_ASSERT_EQUAL_UINT32(16, strlen(out));
}

}  // namespace

void setUp() {}
void tearDown() {}

// --- AC-1: button ------------------------------------------------------------

void test_short_press_fires_on_release() {
  Button b = {BUTTON_START, 1000};
  char events[8] = "";
  hold(b, true, 300, events);
  TEST_ASSERT_EQUAL_STRING("", events);
  hold(b, false, 100, events);
  TEST_ASSERT_EQUAL_STRING("S", events);
}

void test_bounce_under_30_ms_is_ignored() {
  Button b = {BUTTON_START, 1000};
  char events[8] = "";
  hold(b, true, 20, events);
  hold(b, false, 200, events);
  TEST_ASSERT_EQUAL_STRING("", events);
  TEST_ASSERT_FALSE(b.state.pressed);
  // A bounce inside a real press does not end it.
  hold(b, true, 100, events);
  hold(b, false, 20, events);
  hold(b, true, 100, events);
  TEST_ASSERT_EQUAL_STRING("", events);
  hold(b, false, 50, events);
  TEST_ASSERT_EQUAL_STRING("S", events);
}

void test_hold_of_1_9_s_is_short() {
  Button b = {BUTTON_START, 0};
  char events[8] = "";
  hold(b, true, 1900, events);
  hold(b, false, 100, events);
  TEST_ASSERT_EQUAL_STRING("S", events);
}

void test_long_press_fires_at_2_s_while_held_and_release_fires_nothing() {
  Button b = {BUTTON_START, 0};
  char events[8] = "";
  hold(b, true, 2000, events);
  TEST_ASSERT_EQUAL_STRING("", events);  // the 2 s mark is at nowMs 2000
  hold(b, true, 1, events);
  TEST_ASSERT_EQUAL_STRING("L", events);
  hold(b, true, 3000, events);
  hold(b, false, 100, events);
  TEST_ASSERT_EQUAL_STRING("L", events);
}

void test_button_held_at_boot_fires_nothing_until_released() {
  Button b = {buttonHeldAtBoot(0), 0};
  char events[8] = "";
  hold(b, true, 1000, events);
  hold(b, false, 100, events);
  TEST_ASSERT_EQUAL_STRING("", events);
  TEST_ASSERT_FALSE(b.state.pressed);
  // The next real press works.
  hold(b, true, 100, events);
  hold(b, false, 100, events);
  TEST_ASSERT_EQUAL_STRING("S", events);
}

// --- AC-2, AC-3: entering and stepping ----------------------------------------

void test_happy_path_enter_then_step() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 12000, FAULT_BIT_OVERHEAT);
  // Held since 11000: a press at 12000 switches on the next reading.
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 12000));
  TEST_ASSERT_EQUAL_UINT8(DEMO_SHADING, sim.demo.step);
  expectDemo(reading(sim, 13000), FAULT_BIT_SHADING, 1000);
}

void test_switch_on_a_reading_moment_has_age_0() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 11000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 12000));
  expectDemo(reading(sim, 12000), FAULT_BIT_SHADING, 0);
}

void test_long_press_with_demo_off_does_nothing() {
  Sim sim = start();
  TEST_ASSERT_FALSE(press(sim, BUTTON_LONG, 500));
  TEST_ASSERT_FALSE(sim.demo.active);
  const FaultState s = reading(sim, 1000);
  TEST_ASSERT_FALSE(isDemo(s));
  TEST_ASSERT_EQUAL_HEX8(0, s.mask);
}

void test_quick_press_waits_for_10_s_from_the_first_sent_reading() {
  Sim sim = enterDemo();  // first sent at 1000
  readDemo(sim, 2000, 4000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 4500));
  TEST_ASSERT_EQUAL_UINT8(PENDING_NEXT, sim.demo.pending);
  TEST_ASSERT_FALSE(press(sim, BUTTON_SHORT, 6500));  // only one is remembered
  // Overheat stays on the wire 1000 to 10000: 10 readings.
  readDemo(sim, 5000, 10000, FAULT_BIT_OVERHEAT);
  // The 10 s mark (11000, not 10500 from the press): the switch, age 0.
  expectDemo(reading(sim, 11000), FAULT_BIT_SHADING, 0);
  TEST_ASSERT_EQUAL_UINT8(PENDING_NONE, sim.demo.pending);
  // Shading also stays 10 readings before the next one.
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 11500));
  readDemo(sim, 12000, 20000, FAULT_BIT_SHADING);
  expectDemo(reading(sim, 21000), FAULT_BIT_LOW_OUTPUT, 0);
}

void test_four_switches_wrap_to_overheat() {
  Sim sim = enterDemo();
  const uint8_t order[] = {FAULT_BIT_SHADING, FAULT_BIT_LOW_OUTPUT, FAULT_BIT_PANEL_CUT,
                           FAULT_BIT_OVERHEAT};
  uint32_t t = 2000;
  for (uint8_t i = 0; i < 4; i++) {
    readDemo(sim, t, t + 9000, sim.previousSentMask);
    t += 10000;
    TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, t - 500));
    expectDemo(reading(sim, t), order[i], 500);
    t += 1000;
  }
}

void test_every_demo_reading_carries_exactly_one_bit() {
  Sim sim = enterDemo();
  for (uint32_t t = 2000; t < 120000; t += 1000) {
    if (t % 3000 == 0) press(sim, BUTTON_SHORT, t - 200);
    const FaultState s = reading(sim, t, realState(FAULT_BIT_SHADING | FAULT_BIT_OVERHEAT, false, 9000));
    TEST_ASSERT_TRUE(isDemo(s));
    TEST_ASSERT_TRUE(s.mask != 0 && (s.mask & (s.mask - 1)) == 0);
  }
}

// --- AC-4: ending ------------------------------------------------------------

void test_long_press_before_10_s_shows_end_and_ends_at_the_mark() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 3000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_LONG, 3000));
  TEST_ASSERT_EQUAL_UINT8(PENDING_END, sim.demo.pending);
  expectLine2(sim.demo, "DEMO END        ");
  TEST_ASSERT_FALSE(press(sim, BUTTON_SHORT, 3500));  // any press with an end remembered
  TEST_ASSERT_FALSE(press(sim, BUTTON_LONG, 3600));
  readDemo(sim, 4000, 10000, FAULT_BIT_OVERHEAT);
  const FaultState s = reading(sim, 11000);
  TEST_ASSERT_FALSE(isDemo(s));
  TEST_ASSERT_EQUAL_HEX8(0, s.mask);
  TEST_ASSERT_FALSE(sim.demo.active);
}

void test_long_press_drops_a_remembered_next() {
  Sim sim = enterDemo();
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 1500));
  TEST_ASSERT_TRUE(press(sim, BUTTON_LONG, 1700));  // the end replaces the remembered next
  TEST_ASSERT_EQUAL_UINT8(PENDING_END, sim.demo.pending);
  readDemo(sim, 2000, 10000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_FALSE(isDemo(reading(sim, 11000)));
}

void test_long_press_after_10_s_ends_on_the_next_reading() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 12000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_LONG, 12000));
  TEST_ASSERT_FALSE(sim.demo.active);
  const FaultState s = reading(sim, 13000);
  TEST_ASSERT_FALSE(isDemo(s));
  TEST_ASSERT_EQUAL_HEX8(0, s.mask);
}

void test_presses_wait_while_a_handover_is_owed() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 12000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_LONG, 12000));
  TEST_ASSERT_FALSE(press(sim, BUTTON_SHORT, 12500));  // the end has not reached the wire
  TEST_ASSERT_FALSE(isDemo(reading(sim, 13000)));
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 13500));  // now it has

  Sim fresh = start();
  TEST_ASSERT_TRUE(press(fresh, BUTTON_SHORT, 500));
  TEST_ASSERT_FALSE(press(fresh, BUTTON_LONG, 700));  // the start has not reached the wire
  TEST_ASSERT_TRUE(isDemo(reading(fresh, 1000)));
}

void test_auto_exit_after_5_minutes_without_a_press() {
  Sim sim = enterDemo();  // last press at 500
  readDemo(sim, 2000, 300000, FAULT_BIT_OVERHEAT);
  const FaultState s = reading(sim, 301000);  // 300500 ms after the press
  TEST_ASSERT_FALSE(isDemo(s));
  TEST_ASSERT_FALSE(sim.demo.active);
}

void test_a_press_restarts_the_idle_clock() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 200000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 200500));
  readDemo(sim, 201000, 500000, FAULT_BIT_SHADING);
  TEST_ASSERT_FALSE(isDemo(reading(sim, 501000)));
}

// --- AC-5, AC-6: real faults and the handover ----------------------------------

void test_handover_into_and_out_of_demo_with_a_real_overheat() {
  Sim sim = start();
  const FaultState real = realState(FAULT_BIT_OVERHEAT, false, 20000);
  TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_OVERHEAT, reading(sim, 1000, real).mask);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 1500));
  // Handover: no fault bit, demo flag on.
  const FaultState blank = reading(sim, 2000, real);
  TEST_ASSERT_TRUE(isDemo(blank));
  TEST_ASSERT_EQUAL_HEX8(0, blank.mask);
  TEST_ASSERT_EQUAL_UINT32(0, blank.agesMs[FAULT_INDEX_OVERHEAT]);
  // Then the demo overheat, aged from the press; held counts from here.
  expectDemo(reading(sim, 3000, real), FAULT_BIT_OVERHEAT, 1500);
  for (uint32_t t = 4000; t <= 12000; t += 1000) TEST_ASSERT_TRUE(isDemo(reading(sim, t, real)));
  TEST_ASSERT_TRUE(press(sim, BUTTON_LONG, 12500));  // held from 3000 only at 13000: remembered
  TEST_ASSERT_EQUAL_UINT8(PENDING_END, sim.demo.pending);
  // At the mark: demo off, the overheat held back for one reading.
  const FaultState out = reading(sim, 13000, real);
  TEST_ASSERT_FALSE(isDemo(out));
  TEST_ASSERT_EQUAL_HEX8(0, out.mask);
  // Then the real overheat with its true age.
  const FaultState back = reading(sim, 14000, realState(FAULT_BIT_OVERHEAT, false, 33000));
  TEST_ASSERT_FALSE(isDemo(back));
  TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_OVERHEAT, back.mask);
  TEST_ASSERT_EQUAL_UINT32(33000, back.agesMs[FAULT_INDEX_OVERHEAT]);
}

void test_real_fault_hidden_in_demo_shows_at_once_when_demo_ends() {
  Sim sim = enterDemo();
  // A real shading opens during demo overheat: never sent with the demo flag.
  for (uint32_t t = 2000; t <= 12000; t += 1000) {
    const FaultState s = reading(sim, t, realState(FAULT_BIT_SHADING, false, t - 2000));
    TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_OVERHEAT, s.mask);
  }
  TEST_ASSERT_TRUE(press(sim, BUTTON_LONG, 12000));
  // Demo ends: only the demo overheat bit is held back, the real shading shows.
  const FaultState s = reading(sim, 13000, realState(FAULT_BIT_SHADING, false, 11000));
  TEST_ASSERT_FALSE(isDemo(s));
  TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_SHADING, s.mask);
  TEST_ASSERT_EQUAL_UINT32(11000, s.agesMs[FAULT_INDEX_SHADING]);
}

void test_real_fault_matching_the_last_demo_step_reopens_one_reading_later() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 12000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_LONG, 12000));
  const FaultState real = realState(FAULT_BIT_OVERHEAT, false, 5000);
  TEST_ASSERT_EQUAL_HEX8(0, reading(sim, 13000, real).mask);
  TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_OVERHEAT, reading(sim, 14000, real).mask);
}

void test_demo_off_sends_the_real_state() {
  Sim sim = start();
  const FaultState real = realState(FAULT_BIT_PANEL_CUT | FAULT_BIT_LOW_OUTPUT, true, 4000);
  const FaultState s = reading(sim, 1000, real);
  TEST_ASSERT_EQUAL_HEX8(real.mask, s.mask);
  TEST_ASSERT_EQUAL_HEX8(FLAG_BIT_DARK, s.flags);
  TEST_ASSERT_EQUAL_UINT32(4000, s.agesMs[FAULT_INDEX_PANEL_CUT]);
}

// --- AC-7: dark and shading -----------------------------------------------------

void test_next_step_skips_shading_while_dark() {
  TEST_ASSERT_EQUAL_UINT8(DEMO_SHADING, nextStep(DEMO_OVERHEAT, false));
  TEST_ASSERT_EQUAL_UINT8(DEMO_LOW_OUTPUT, nextStep(DEMO_OVERHEAT, true));
  TEST_ASSERT_EQUAL_UINT8(DEMO_OVERHEAT, nextStep(DEMO_PANEL_CUT, true));
}

void test_press_at_night_goes_from_overheat_to_low_output() {
  Sim sim = start();
  const FaultState night = realState(0, true);
  reading(sim, 0, night);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 500));
  for (uint32_t t = 1000; t <= 11000; t += 1000) {
    const FaultState s = reading(sim, t, night);
    TEST_ASSERT_TRUE(isDark(s));
    TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_OVERHEAT, s.mask);
  }
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 11500));
  const FaultState s = reading(sim, 12000, night);
  TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_LOW_OUTPUT, s.mask);
  TEST_ASSERT_TRUE(isDark(s));
  TEST_ASSERT_TRUE(isDemo(s));
}

void test_dark_during_demo_shading_moves_on_at_the_10_s_mark() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 11000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 11500));
  expectDemo(reading(sim, 12000), FAULT_BIT_SHADING, 500);  // held from 22000
  // Night falls at 15000: shading stays, dark flag set, until the 10 s mark.
  for (uint32_t t = 15000; t <= 21000; t += 1000) {
    const FaultState s = reading(sim, t, realState(0, true));
    TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_SHADING, s.mask);
    TEST_ASSERT_TRUE(isDark(s));
  }
  expectLine2(sim.demo, "DEMO SHADED    >");
  const FaultState s = reading(sim, 22000, realState(0, true));
  TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_LOW_OUTPUT, s.mask);
  TEST_ASSERT_TRUE(isDark(s));
}

void test_dark_when_demo_shading_is_already_held_moves_on_at_once() {
  Sim sim = enterDemo();
  readDemo(sim, 2000, 11000, FAULT_BIT_OVERHEAT);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 11500));
  readDemo(sim, 12000, 25000, FAULT_BIT_SHADING);
  const FaultState s = reading(sim, 26000, realState(0, true));
  TEST_ASSERT_EQUAL_HEX8(FAULT_BIT_LOW_OUTPUT, s.mask);
}

// --- AC-8, AC-9: LCD, LED, buzzer -----------------------------------------------

void test_demo_line_texts() {
  DemoState demo = DEMO_START;
  char out[FAULT_TEXT_SIZE] = "unchanged";
  TEST_ASSERT_FALSE(formatDemoLine2(out, demo));
  TEST_ASSERT_EQUAL_STRING("unchanged", out);

  demo.active = true;
  demo.step = DEMO_OVERHEAT;
  expectLine2(demo, "DEMO OVERHEAT   ");
  demo.step = DEMO_SHADING;
  expectLine2(demo, "DEMO SHADED     ");
  demo.step = DEMO_LOW_OUTPUT;
  expectLine2(demo, "DEMO LOW OUT    ");
  demo.step = DEMO_PANEL_CUT;
  expectLine2(demo, "DEMO PANEL CUT  ");
  demo.pending = PENDING_NEXT;
  expectLine2(demo, "DEMO PANEL CUT >");
  demo.pending = PENDING_END;
  expectLine2(demo, "DEMO END        ");
}

void test_handover_reading_shows_the_step_with_the_led_off() {
  Sim sim = start();
  const FaultState real = realState(FAULT_BIT_OVERHEAT, false, 9000);
  reading(sim, 1000, real);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 1500));
  const FaultState blank = reading(sim, 2000, real);
  TEST_ASSERT_EQUAL_HEX8(0, blank.mask);  // `main.cpp` drives the LED from the sent mask
  expectLine2(sim.demo, "DEMO OVERHEAT   ");
}

void test_demo_shading_is_silent_and_demo_panel_cut_beeps() {
  TEST_ASSERT_FALSE(buzzerNext(BUZZER_IDLE, FAULT_BIT_OVERHEAT, FAULT_BIT_SHADING, 1000).active);
  TEST_ASSERT_FALSE(buzzerNext(BUZZER_IDLE, FAULT_BIT_SHADING, FAULT_BIT_LOW_OUTPUT, 1000).active);
  TEST_ASSERT_TRUE(buzzerNext(BUZZER_IDLE, FAULT_BIT_LOW_OUTPUT, FAULT_BIT_PANEL_CUT, 1000).active);
  // After a handover blank the demo overheat beeps one reading later.
  TEST_ASSERT_TRUE(buzzerNext(BUZZER_IDLE, 0, FAULT_BIT_OVERHEAT, 1000).active);
}

void test_click_sounds_for_40_ms() {
  const uint32_t until = 1000 + DEMO_CLICK_MS;
  TEST_ASSERT_TRUE(buzzerPinOn(BUZZER_IDLE, until, 1000));
  TEST_ASSERT_TRUE(buzzerPinOn(BUZZER_IDLE, until, 1039));
  TEST_ASSERT_FALSE(buzzerPinOn(BUZZER_IDLE, until, 1040));
}

void test_click_is_dropped_while_the_three_beeps_run() {
  const BuzzerState beeping = {true, 1000};
  TEST_ASSERT_FALSE(buzzerPinOn(beeping, 1200 + DEMO_CLICK_MS, 1200));  // a gap between beeps
  TEST_ASSERT_TRUE(buzzerPinOn(beeping, 1200 + DEMO_CLICK_MS, 1000));   // a beep itself
  // After the pattern ends, a due click sounds even if `active` is not cleared yet.
  TEST_ASSERT_TRUE(buzzerPinOn(beeping, 1900 + DEMO_CLICK_MS, 1900));
}

void test_accepted_presses_and_ignored_presses() {
  Sim sim = start();
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 500));   // starts demo: click
  reading(sim, 1000);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, 1500));  // remembers next: click
  TEST_ASSERT_FALSE(press(sim, BUTTON_SHORT, 1700));  // changes nothing: no click
  TEST_ASSERT_FALSE(press(sim, BUTTON_NONE, 1800));
}

// --- Self test overlay ------------------------------------------------------------

void test_selftest_overlay_only_with_demo_off_and_no_handover() {
  Sim sim = start();
  TEST_ASSERT_TRUE(demoAllowsSelftestOverlay(sim.demo));
  press(sim, BUTTON_SHORT, 500);
  TEST_ASSERT_FALSE(demoAllowsSelftestOverlay(sim.demo));  // handover owed
  reading(sim, 1000);
  TEST_ASSERT_FALSE(demoAllowsSelftestOverlay(sim.demo));  // demo on
  readDemo(sim, 2000, 12000, FAULT_BIT_OVERHEAT);
  press(sim, BUTTON_LONG, 12000);
  TEST_ASSERT_FALSE(demoAllowsSelftestOverlay(sim.demo));  // end not sent yet
  reading(sim, 13000);
  TEST_ASSERT_TRUE(demoAllowsSelftestOverlay(sim.demo));
}

// --- millis() wrap ------------------------------------------------------------------

void test_millis_wrap_mid_step_keeps_age_and_the_10_s_rule() {
  const uint32_t t0 = 0xFFFFFFFFUL - 4499UL;  // the wrap comes 4.5 s in
  Sim sim = start();
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, t0));
  uint32_t t = t0 + 500;
  expectDemo(reading(sim, t), FAULT_BIT_OVERHEAT, 500);
  TEST_ASSERT_TRUE(press(sim, BUTTON_SHORT, t + 3000));  // not held: remembered
  for (int i = 1; i <= 9; i++) {
    t += 1000;
    expectDemo(reading(sim, t), FAULT_BIT_OVERHEAT, 500 + 1000UL * i);
  }
  t += 1000;
  expectDemo(reading(sim, t), FAULT_BIT_SHADING, 0);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_short_press_fires_on_release);
  RUN_TEST(test_bounce_under_30_ms_is_ignored);
  RUN_TEST(test_hold_of_1_9_s_is_short);
  RUN_TEST(test_long_press_fires_at_2_s_while_held_and_release_fires_nothing);
  RUN_TEST(test_button_held_at_boot_fires_nothing_until_released);
  RUN_TEST(test_happy_path_enter_then_step);
  RUN_TEST(test_switch_on_a_reading_moment_has_age_0);
  RUN_TEST(test_long_press_with_demo_off_does_nothing);
  RUN_TEST(test_quick_press_waits_for_10_s_from_the_first_sent_reading);
  RUN_TEST(test_four_switches_wrap_to_overheat);
  RUN_TEST(test_every_demo_reading_carries_exactly_one_bit);
  RUN_TEST(test_long_press_before_10_s_shows_end_and_ends_at_the_mark);
  RUN_TEST(test_long_press_drops_a_remembered_next);
  RUN_TEST(test_long_press_after_10_s_ends_on_the_next_reading);
  RUN_TEST(test_presses_wait_while_a_handover_is_owed);
  RUN_TEST(test_auto_exit_after_5_minutes_without_a_press);
  RUN_TEST(test_a_press_restarts_the_idle_clock);
  RUN_TEST(test_handover_into_and_out_of_demo_with_a_real_overheat);
  RUN_TEST(test_real_fault_hidden_in_demo_shows_at_once_when_demo_ends);
  RUN_TEST(test_real_fault_matching_the_last_demo_step_reopens_one_reading_later);
  RUN_TEST(test_demo_off_sends_the_real_state);
  RUN_TEST(test_next_step_skips_shading_while_dark);
  RUN_TEST(test_press_at_night_goes_from_overheat_to_low_output);
  RUN_TEST(test_dark_during_demo_shading_moves_on_at_the_10_s_mark);
  RUN_TEST(test_dark_when_demo_shading_is_already_held_moves_on_at_once);
  RUN_TEST(test_demo_line_texts);
  RUN_TEST(test_handover_reading_shows_the_step_with_the_led_off);
  RUN_TEST(test_demo_shading_is_silent_and_demo_panel_cut_beeps);
  RUN_TEST(test_click_sounds_for_40_ms);
  RUN_TEST(test_click_is_dropped_while_the_three_beeps_run);
  RUN_TEST(test_accepted_presses_and_ignored_presses);
  RUN_TEST(test_selftest_overlay_only_with_demo_off_and_no_handover);
  RUN_TEST(test_millis_wrap_mid_step_keeps_age_and_the_10_s_rule);
  return UNITY_END();
}
