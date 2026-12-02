#include "status_led.h"

#include <Arduino.h>
#include <atomic>
#include <freertos/FreeRTOS.h>
#include <freertos/timers.h>

#include "config.h"

namespace {

std::atomic<bool> wifiIsUp{false};
std::atomic<bool> lastPostOk{false};
std::atomic<uint32_t> lastOkMs{0};
bool blinkOn = false;  // timer task only

// Pure: what the LED shows for this state. Blink phase is the caller's.
enum class LedMode : uint8_t { Off, Solid, Blink };

LedMode ledMode(bool up, bool ok, uint32_t okAgeMs) {
  if (!up) return LedMode::Off;
  if (ok && okAgeMs < LED_FRESH_OK_MS) return LedMode::Solid;
  return LedMode::Blink;
}

void onTick(TimerHandle_t) {
  const LedMode mode = ledMode(wifiIsUp, lastPostOk, millis() - lastOkMs);
  blinkOn = mode == LedMode::Blink ? !blinkOn : false;
  digitalWrite(PIN_STATUS_LED, mode == LedMode::Solid || blinkOn ? HIGH : LOW);
}

}  // namespace

void startStatusLed() {
  pinMode(PIN_STATUS_LED, OUTPUT);
  digitalWrite(PIN_STATUS_LED, LOW);
  TimerHandle_t timer = xTimerCreate("status-led", pdMS_TO_TICKS(LED_TICK_MS), pdTRUE, nullptr, onTick);
  xTimerStart(timer, 0);
}

void publishWifi(bool up) { wifiIsUp = up; }

void publishPostResult(bool ok, uint32_t nowMs) {
  if (ok) lastOkMs = nowMs;
  lastPostOk = ok;
}
