// Uno sketch (spec 0003). Reads the five sensors, prints one checked `R` line
// per second and a `C` line on spec 0002's schedule to the ESP32 over hardware
// Serial, and drives the LCD, fault LED and buzzer. Never waits on the link.
// The demo button on pin 6 (spec 0009) replaces what is sent while demo mode
// is on; the real fault rules keep running underneath.
// Limits set from the app arrive on an `L` line over pin 9 (spec 0014): the Uno
// checks them, uses them at once, keeps them in EEPROM, and confirms them on
// its next `C` line.
//
// This file is the edge: it owns the timers, the sample sums and the one
// shared line buffer. The conversions, line format, LCD text, fault decision
// and beep pattern are pure functions in their own files.
//
// The release build prints only `R` and `C` lines on Serial; any debug output
// must start with '#'.
#include <Arduino.h>
#include <EEPROM.h>
#include <LiquidCrystal.h>
#include <SoftwareSerial.h>
#include <avr/wdt.h>

#include "buzzer.h"
#include "conversions.h"
#include "demo.h"
#include "fault_text.h"
#include "faults.h"
#include "lcd_view.h"
#include "limit_store.h"
#include "limits.h"
#include "limits_line.h"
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
// The limits in use: `limits.h`, replaced at boot by the EEPROM record and
// later by an accepted `L` line (spec 0014). Open faults keep their state.
Limits activeLimits = LIMITS;
bool configOwed = false;  // a `C` line confirming new limits, sent on the next free slot

// The `L` line reader on pin 9, receive only (spec 0014, AC-7).
SoftwareSerial linkDown(PIN_LINK_RX_DOWN, PIN_LINK_TX_UNUSED);
char downLine[LIMITS_LINE_BUFFER_SIZE];
uint8_t downLength = 0;
bool downOverflow = false;  // drop the rest of an overlong line up to its newline

FaultTracker tracker = FAULT_TRACKER_START;  // the fault rules' memory (specs 0005, 0008)
uint8_t previousSentMask = 0;  // the mask actually sent on the last reading
BuzzerState buzzer = BUZZER_IDLE;
bool buzzerWasOn = false;

// Demo button (spec 0009).
ButtonState button = BUTTON_START;
DemoState demo = DEMO_START;
bool lastDark = false;      // the last reading's real dark flag, for the press handler
uint32_t clickUntilMs = 0;  // the 40 ms click is due until this time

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

// The LM35 sources current well but can sink almost none, so it cannot pull the
// ADC's sample capacitor down after a high channel: with the dust knob near 5 V
// read just before it, a 15 C room showed 42 C. Converting the ATmega328P's
// internal 0 V channel first empties the capacitor, and the LM35 then only has
// to charge it up. One conversion, about 110 us; the next analogRead rewrites
// ADMUX, so nothing else changes.
void emptyAdcSampleCap() {
  constexpr uint8_t MUX_INTERNAL_GND = 0x0F;  // MUX3..0 = 1111 selects 0 V (GND)
  ADMUX = (ADMUX & 0xF0) | MUX_INTERNAL_GND;
  ADCSRA |= _BV(ADSC);
  while ((ADCSRA & _BV(ADSC)) != 0) {
  }
}

void sampleChannels() {
  for (uint8_t ch = 0; ch < CHANNEL_COUNT; ch++) {
    if (ch == CH_TEMP) emptyAdcSampleCap();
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
  // Line 2: `DEMO ...` while demo mode is on (spec 0009, AC-8), even on a
  // handover reading. Else (spec 0008, AC-9) open faults take turns every 2 s
  // (`SHADED 22%`), else `NIGHT L4%` while dark, else the normal line.
  if (formatDemoLine2(text, demo)) {
    // demo line written
  } else if (!formatFaultLine2(text, faults.mask, values, nowMs)) {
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

  // The real rules always advance, in and out of demo mode (spec 0009, AC-5).
  const FaultStep step = stepFaults(tracker, values, activeLimits, nowMs);
  tracker = step.next;
  lastDark = (step.state.flags & FLAG_BIT_DARK) != 0;

  demo = demoOnReading(demo, lastDark, nowMs);
  FaultState sent = demoSent(step.state, demo, previousSentMask, nowMs);
#ifdef LINK_SELF_TEST
  // The overlay changes only what is sent, never the tracker, and never while
  // the demo button is in charge or a handover is owed.
  if (demoAllowsSelftestOverlay(demo)) sent = selftestDemoOverlay(sent, nowMs - runStartMs);
#endif

  seq++;
  startLine(buildReadingLine(line, {seq, sent, values, raw}));

  showLcd(values, sent, nowMs);
  digitalWrite(PIN_FAULT_LED, sent.mask != 0 ? HIGH : LOW);
  buzzer = buzzerNext(buzzer, previousSentMask, sent.mask, nowMs);
  previousSentMask = sent.mask;
  demo = demoAfterSend(demo, sent.mask, nowMs);
}

void pollButton(uint32_t nowMs) {
  const ButtonStep step = buttonNext(button, digitalRead(PIN_DEMO_BUTTON) == LOW, nowMs);
  button = step.next;
  if (step.event == BUTTON_NONE) return;
  const DemoPress press = demoOnPress(demo, step.event, lastDark, nowMs);
  demo = press.next;
  if (press.accepted) clickUntilMs = nowMs + DEMO_CLICK_MS;
}

void sendConfig() {
  startLine(buildConfigLine(line, activeLimits));
  configOwed = false;
  const bool fast = nextConfigMs - runStartMs < CONFIG_FAST_PERIOD_MS;
  nextConfigMs += fast ? CONFIG_FAST_INTERVAL_MS : CONFIG_SLOW_INTERVAL_MS;
}

// Writes the record only when it differs from what EEPROM holds (`put` also
// skips equal bytes). About 15 bytes at 3.3 ms each: the one accepted block
// in the loop, and only when the limits change (spec 0014, AC-8).
void saveLimits(const Limits &limits) {
  const LimitRecord next = encodeLimitRecord(limits);
  LimitRecord stored;
  EEPROM.get(LIMIT_RECORD_ADDRESS, stored);
  if (memcmp(stored.bytes, next.bytes, LIMIT_RECORD_SIZE) != 0) EEPROM.put(LIMIT_RECORD_ADDRESS, next);
}

// At boot: the EEPROM record if it is whole and in range, else `limits.h`.
Limits loadLimits() {
  LimitRecord stored;
  EEPROM.get(LIMIT_RECORD_ADDRESS, stored);
  Limits loaded = LIMITS;
  return decodeLimitRecord(stored, LIMITS, loaded) ? loaded : LIMITS;
}

void applyLimitsLine() {
  Limits next = activeLimits;
  if (!parseLimitsLine(downLine, downLength, activeLimits, next)) return;
  // The same limits again (the server repeats them until it sees our `C`
  // line): no EEPROM write, no extra `C` line.
  if (sameAdjustableLimits(next, activeLimits)) return;
  activeLimits = next;
  saveLimits(activeLimits);
  configOwed = true;
}

// Reads what has arrived on pin 9 without waiting.
void pollLinkDown() {
  while (linkDown.available() > 0) {
    const char c = static_cast<char>(linkDown.read());
    if (c == '\n') {
      if (!downOverflow) applyLimitsLine();
      downLength = 0;
      downOverflow = false;
    } else if (c == '\r' || downOverflow) {
      // skip
    } else if (downLength < LIMITS_LINE_BUFFER_SIZE - 1) {
      downLine[downLength++] = c;
    } else {
      downOverflow = true;
    }
  }
}

void driveBuzzer(uint32_t nowMs) {
  // Keep a finished click in the near past, so the signed check never sees an
  // old one as due again after a long idle (millis() wrap).
  if (static_cast<int32_t>(clickUntilMs - nowMs) <= 0) clickUntilMs = nowMs;
  const bool on = buzzerPinOn(buzzer, clickUntilMs, nowMs);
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
  // A mains spike (projector, hair dryer) can freeze the chip; the watchdog
  // restarts it after 4 s without a loop() pass.
  wdt_enable(WDTO_4S);
  Serial.begin(SERIAL_BAUD);
  pinMode(PIN_FAULT_LED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_FAULT_LED, LOW);
  digitalWrite(PIN_BUZZER, LOW);
  pinMode(PIN_DEMO_BUTTON, INPUT_PULLUP);
  activeLimits = loadLimits();  // the LED, LCD and buzzer use these from the first reading
  linkDown.begin(SERIAL_BAUD);
  pinMode(PIN_LINK_RX_DOWN, INPUT_PULLUP);  // an unplugged wire reads idle, not noise

  lcd.begin(LCD_COLUMNS, LCD_ROWS);
  lcd.setCursor(0, 0);
  lcd.print(F("Solar monitor   "));
  lcd.setCursor(0, 1);
  lcd.print(F("starting        "));

  const uint32_t nowMs = millis();
  // A button held at power up fires nothing until it is released (AC-1).
  if (digitalRead(PIN_DEMO_BUTTON) == LOW) button = buttonHeldAtBoot(nowMs);
#ifdef LINK_SELF_TEST
  nextSelftestMs = nowMs;
#else
  startRun(nowMs);
#endif
}

void loop() {
  wdt_reset();
  const uint32_t nowMs = millis();
  pumpSerial();
  driveBuzzer(nowMs);

#ifdef LINK_SELF_TEST
  if (!running) {
    runSelftestLines(nowMs);
    return;
  }
#endif

  pollButton(nowMs);
  pollLinkDown();
  if (isDue(nowMs, nextSampleMs)) {
    sampleChannels();
    nextSampleMs += SAMPLE_INTERVAL_MS;  // catch up timer, never drifts
  }
  if (!lineBusy && isDue(nowMs, nextReadingMs)) {
    sendReading(nowMs);
    nextReadingMs += READING_INTERVAL_MS;
  }
  if (!lineBusy && isDue(nowMs, nextConfigMs)) sendConfig();
  // Confirm new limits on the next free slot, without moving the schedule.
  if (!lineBusy && configOwed) {
    startLine(buildConfigLine(line, activeLimits));
    configOwed = false;
  }
}
