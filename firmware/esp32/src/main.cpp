// ESP32 sketch (spec 0003). WiFi only: a reader task takes the Uno's lines
// off Serial2 (GPIO16) into one slot mailboxes, and the main loop keeps WiFi
// and time up and posts the newest reading to the server.
//
// Log (USB, 115200), one line per event: RX, DROP, SESSION, WIFI, TIME, POST,
// and every 60 s a STATS line.
#include <Arduino.h>

#include "config.h"
#include "line_check.h"
#include "network.h"
#include "poster.h"
#include "reader.h"
#include "status_led.h"

namespace {

uint32_t nextStatsMs = STATS_INTERVAL_MS;

void printStats() {
  char drops[160];
  size_t used = 0;
  for (uint8_t i = 0; i < DROP_REASON_COUNT && used < sizeof drops; i++) {
    used += snprintf(drops + used, sizeof drops - used, "%s%s:%lu", i == 0 ? "" : ",",
                     dropReasonName(static_cast<DropReason>(i)),
                     static_cast<unsigned long>(linkCounters.drops[i].load()));
  }
  Serial.printf("STATS rx=%lu gaps=%lu drops=%s comments=%lu posts ok=%lu fail=%lu heap=%lu "
                "session rx=%lu seq=%lu..%lu\n",
                static_cast<unsigned long>(linkCounters.rx.load()),
                static_cast<unsigned long>(linkCounters.gaps.load()), drops,
                static_cast<unsigned long>(linkCounters.comments.load()),
                static_cast<unsigned long>(postsOk()), static_cast<unsigned long>(postsFailed()),
                static_cast<unsigned long>(ESP.getFreeHeap()),
                static_cast<unsigned long>(linkCounters.sessionRx.load()),
                static_cast<unsigned long>(linkCounters.firstSeq.load()),
                static_cast<unsigned long>(linkCounters.lastSeq.load()));
}

}  // namespace

void setup() {
  Serial.begin(LOG_BAUD);
  Serial.println("BOOT solar link");
  startStatusLed();
  startReader();
  startNetwork();
  startPoster();
}

void loop() {
  maintainNetwork(millis());
  maybePost(millis());

  const uint32_t nowMs = millis();
  if (static_cast<int32_t>(nowMs - nextStatsMs) >= 0) {
    printStats();
    nextStatsMs = nowMs + STATS_INTERVAL_MS;
  }
  vTaskDelay(1);  // yield a tick to the idle task; the reader runs in its own task
}
