// ESP32 pins, intervals and timeouts (spec 0003, "ESP32 structure",
// "Posting state machine", "WiFi and time", "Status LED").
#pragma once

#include <stdint.h>
#include <time.h>

// Serial link from the Uno (through the 1k + 2k divider) on RX. TX (GPIO 17)
// carries the `L` limits line to Uno pin 9, wired straight (spec 0014): the
// ESP32's 3.3 V high is above the Uno's 3.0 V input threshold.
constexpr int PIN_LINK_RX = 16;
constexpr int PIN_LINK_TX = 17;
constexpr uint32_t LINK_BAUD = 9600;
constexpr int LINK_RX_BUFFER_SIZE = 1024;

constexpr int PIN_STATUS_LED = 2;
constexpr uint32_t LOG_BAUD = 115200;

// Reader task.
constexpr uint32_t READER_STACK_BYTES = 6 * 1024;
constexpr int READER_PRIORITY = 2;
constexpr int READER_CORE = 1;
constexpr uint32_t READER_IDLE_MS = 5;

// Posting.
constexpr uint32_t POST_INTERVAL_MS = 5000;
constexpr uint32_t POST_TIMEOUT_LONG_MS = 65000;   // first post after boot or after a failure
constexpr uint32_t POST_TIMEOUT_SHORT_MS = 10000;
constexpr uint32_t AGE_MS_MAX = 86400000;
constexpr const char *READINGS_PATH = "/api/readings";

// WiFi and time.
constexpr uint32_t WIFI_RETRY_MS = 5000;
constexpr uint32_t WIFI_RESTART_AFTER_MS = 5UL * 60UL * 1000UL;
constexpr time_t TIME_VALID_AFTER = 1704067200;  // 2024-01-01T00:00:00Z

// Status LED.
constexpr uint32_t LED_TICK_MS = 500;              // 1 Hz blink
constexpr uint32_t LED_FRESH_OK_MS = 15000;

constexpr uint32_t STATS_INTERVAL_MS = 60000;
