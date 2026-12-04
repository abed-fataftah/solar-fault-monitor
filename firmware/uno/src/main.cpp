// Uno sketch (spec 0003). Reads the five sensors, prints one checked `R` line
// per second and a `C` line on spec 0002's schedule to the ESP32 over hardware
// Serial, and drives the LCD, fault LED and buzzer. Never waits on the link.
//
// This file is the edge: it owns the timers, the sample sums and the one
// shared line buffer. The conversions, line format, LCD text, fault decision
// and beep pattern are pure functions in their own files.
//
// The release build prints only `R` and `C` lines on Serial; any debug output
// must start with '#'.
#include <Arduino.h>
#include <LiquidCrystal.h>

#include "buzzer.h"
#include "conversions.h"
#include "fault_text.h"
#include "faults.h"
#include "lcd_view.h"
#include "limits.h"
#include "line_builder.h"
#include "pins.h"
#include "protocol.h"
#ifdef LINK_SELF_TEST
#include "selftest.h"
#endif

namespace {

static_assert(LCD_LINE_SIZE >= FAULT_TEXT_SIZE, "the LCD buffer must fit the fault line");

enum Channel : uint8_t { CH_TEMP, CH_VOLTAGE, CH_LIGHT, CH_CURRENT, CH_DUST, CHANNEL_COUNT };
constexpr uint8_t CHANNEL_PINS[CHANNEL_COUNT] = {PIN_TEMP, PIN_VOLTAGE, PIN_LIGHT, PIN_CURRENT, PIN_DUST};

LiquidCrystal lcd(PIN_LCD_RS, PIN_LCD_E, PIN_LCD_D4, PIN_LCD_D5, PIN_LCD_D6, PIN_LCD_D7);

// The one shared line buffer, sent a few bytes per loop so Serial never blocks.
char line[LINE_BUFFER_SIZE];
uint8_t lineLength = 0;
uint8_t lineSent = 0;  // == lineLength means only the '\n' is left
bool lineBusy = false;

uint16_t sums[CHANNEL_COUNT] = {0};
uint8_t sampleCount = 0;

bool running = false;  // false while the self test prints its golden lines
uint32_t runStartMs = 0;
uint32_t nextSampleMs = 0;
uint32_t nextReadingMs = 0;
uint32_t nextConfigMs = 0;

uint32_t seq = 0;
FaultTracker tracker = FAULT_TRACKER_START;  // the fault rules' memory (specs 0005, 0008)
uint8_t previousMask = 0;
BuzzerState buzzer = BUZZER_IDLE;
bool buzzerWasOn = false;

#ifdef LINK_SELF_TEST
uint8_t selftestIndex = 0;
uint32_t nextSelftestMs = 0;
#endif

bool isDue(uint32_t nowMs, uint32_t dueMs) { return static_cast<int32_t>(nowMs - dueMs) >= 0; }

void startLine(uint8_t length) {
  lineLength = length;
  lineSent = 0;
  lineBusy = true;
}

void pumpSerial() {
  while (lineBusy && Serial.availableForWrite() > 0) {
    if (lineSent < lineLength) {
      Serial.write(line[lineSent++]);
    } else {
      Serial.write('\n');
      lineBusy = false;
    }
  }
}

void startRun(uint32_t nowMs) {
  running = true;
  runStartMs = nowMs;
  nextSampleMs = nowMs;
  nextReadingMs = nowMs + READING_INTERVAL_MS;
  nextConfigMs = nowMs;
}

void sampleChannels() {
  for (uint8_t ch = 0; ch < CHANNEL_COUNT; ch++) {
    analogRead(CHANNEL_PINS[ch]);  // throwaway after switching channel
    const uint16_t value = analogRead(CHANNEL_PINS[ch]);
    if (sampleCount < SAMPLE_COUNT_MAX) sums[ch] += value;
  }
  if (sampleCount < SAMPLE_COUNT_MAX) sampleCount++;
}

float averageRaw(uint8_t ch) {
  return static_cast<float>(sums[ch]) / static_cast<float>(sampleCount);  // NaN if 0, clamped later
}

uint16_t roundedRaw(uint8_t ch) {
  if (sampleCount == 0) return 0;
  return static_cast<uint16_t>((sums[ch] + sampleCount / 2) / sampleCount);
}

void resetSums() {
  for (uint8_t ch = 0; ch < CHANNEL_COUNT; ch++) sums[ch] = 0;
  sampleCount = 0;
}

void showLcd(const Readings &values, const FaultState &faults, uint32_t nowMs) {
  char text[LCD_LINE_SIZE];
  formatLcdLine1(text, values);
  lcd.setCursor(0, 0);
  lcd.print(text);
  // Line 2 (spec 0008, AC-9): open faults take turns every 2 s (`SHADED 22%`),
  // else `NIGHT L4%` while dark, else the normal line.
  if (!formatFaultLine2(text, faults.mask, values, nowMs)) {
    if ((faults.flags & FLAG_BIT_DARK) != 0) formatNightLine2(text, values);
    else formatLcdLine2(text, values);
  }
  lcd.setCursor(0, 1);
  lcd.print(text);
}

void sendReading(uint32_t nowMs) {
  const Readings values = {
      tempCFromRaw(averageRaw(CH_TEMP)),
      voltageVFromRaw(averageRaw(CH_VOLTAGE)),
      currentAFromRaw(averageRaw(CH_CURRENT)),
      lightPctFromRaw(averageRaw(CH_LIGHT)),
      dustPctFromRaw(averageRaw(CH_DUST)),
  };
  const RawCounts raw = {
      roundedRaw(CH_VOLTAGE), roundedRaw(CH_CURRENT), roundedRaw(CH_TEMP),
      roundedRaw(CH_LIGHT),   roundedRaw(CH_DUST),
  };
  resetSums();

  const FaultStep step = stepFaults(tracker, values, LIMITS, nowMs);
  tracker = step.next;
  FaultState faults = step.state;
#ifdef LINK_SELF_TEST
  // The overlay changes only what is sent, never the tracker.
  faults = selftestDemoOverlay(faults, nowMs - runStartMs);
#endif

  seq++;
  startLine(buildReadingLine(line, {seq, faults, values, raw}));

  showLcd(values, faults, nowMs);
  digitalWrite(PIN_FAULT_LED, faults.mask != 0 ? HIGH : LOW);
  buzzer = buzzerNext(buzzer, previousMask, faults.mask, nowMs);
  previousMask = faults.mask;
}

void sendConfig() {
  startLine(buildConfigLine(line, LIMITS));
  const bool fast = nextConfigMs - runStartMs < CONFIG_FAST_PERIOD_MS;
  nextConfigMs += fast ? CONFIG_FAST_INTERVAL_MS : CONFIG_SLOW_INTERVAL_MS;
}

void driveBuzzer(uint32_t nowMs) {
  const bool on = buzzerIsOn(buzzer, nowMs);
  if (on == buzzerWasOn) return;
  buzzerWasOn = on;
  if (BUZZER_IS_PASSIVE) {
    if (on) tone(PIN_BUZZER, BUZZER_PASSIVE_HZ);
    else noTone(PIN_BUZZER);
  } else {
    digitalWrite(PIN_BUZZER, on ? HIGH : LOW);
  }
}

#ifdef LINK_SELF_TEST
void runSelftestLines(uint32_t nowMs) {
  if (lineBusy || !isDue(nowMs, nextSelftestMs)) return;
  if (selftestIndex == SELFTEST_LINE_COUNT) {
    startRun(nowMs);
    return;
  }
  startLine(selftestLine(line, selftestIndex++));
  nextSelftestMs += READING_INTERVAL_MS;
}
#endif

}  // namespace

void setup() {
  Serial.begin(SERIAL_BAUD);
  pinMode(PIN_FAULT_LED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_FAULT_LED, LOW);
  digitalWrite(PIN_BUZZER, LOW);

  lcd.begin(LCD_COLUMNS, LCD_ROWS);
  lcd.setCursor(0, 0);
  lcd.print(F("Solar monitor   "));
  lcd.setCursor(0, 1);
  lcd.print(F("starting        "));

  const uint32_t nowMs = millis();
#ifdef LINK_SELF_TEST
  nextSelftestMs = nowMs;
#else
  startRun(nowMs);
#endif
}

void loop() {
  const uint32_t nowMs = millis();
  pumpSerial();
  driveBuzzer(nowMs);

#ifdef LINK_SELF_TEST
  if (!running) {
    runSelftestLines(nowMs);
    return;
  }
#endif

  if (isDue(nowMs, nextSampleMs)) {
    sampleChannels();
    nextSampleMs += SAMPLE_INTERVAL_MS;  // catch up timer, never drifts
  }
  if (!lineBusy && isDue(nowMs, nextReadingMs)) {
    sendReading(nowMs);
    nextReadingMs += READING_INTERVAL_MS;
  }
  if (!lineBusy && isDue(nowMs, nextConfigMs)) sendConfig();
}
