#include "reader.h"

#include <Arduino.h>
#include <esp_random.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/task.h>
#include <string.h>

#include "config.h"

LinkCounters linkCounters;

namespace {

QueueHandle_t readingBox = nullptr;
QueueHandle_t configBox = nullptr;

// Owned by the reader task only.
struct Session {
  bool started;
  char id[9];
  uint32_t lastSeq;
};

void newSessionId(char *out) { snprintf(out, 9, "%08lx", static_cast<unsigned long>(esp_random())); }

void countDrop(DropReason reason) {
  const uint32_t count = ++linkCounters.drops[static_cast<uint8_t>(reason)];
  Serial.printf("DROP %s count=%lu\n", dropReasonName(reason), static_cast<unsigned long>(count));
}

// A valid R line: session and gap bookkeeping, then the reading box.
void acceptReading(Session &session, const char *line, size_t length, const CheckedLine &checked) {
  if (!session.started || checked.seq <= session.lastSeq) {
    const bool reset = session.started;
    newSessionId(session.id);
    session.started = true;
    linkCounters.sessionRx = 0;
    linkCounters.firstSeq = checked.seq;
    Serial.printf("SESSION %s (%s)\n", session.id, reset ? "uno reset" : "boot");
  } else {
    linkCounters.gaps += checked.seq - session.lastSeq - 1;
  }
  session.lastSeq = checked.seq;
  linkCounters.lastSeq = checked.seq;
  linkCounters.sessionRx++;

  ReadingBox box;
  memcpy(box.text, line, length);
  box.text[length] = '\0';
  box.arrivedMs = millis();
  box.seq = checked.seq;
  box.flags = checked.flags;
  box.mask = checked.mask;
  memcpy(box.sessionId, session.id, sizeof box.sessionId);
  xQueueOverwrite(readingBox, &box);
}

void acceptConfig(const char *line, size_t length) {
  ConfigBox box;
  memcpy(box.text, line, length);
  box.text[length] = '\0';
  xQueueOverwrite(configBox, &box);
}

void handleLine(Session &session, const char *line, size_t length) {
  if (length > 0 && line[0] == '#') {
    linkCounters.comments++;
    return;
  }
  const CheckedLine checked = checkLine(line, length);
  if (!checked.ok) {
    countDrop(checked.reason);
    return;
  }
  linkCounters.rx++;
  Serial.printf("RX %.*s\n", static_cast<int>(length), line);
  if (checked.kind == LineKind::Reading) acceptReading(session, line, length, checked);
  else acceptConfig(line, length);
}

void readerTask(void *) {
  Session session = {false, {0}, 0};
  // Room for 160 characters plus a '\r' before the '\n'.
  char line[MAX_LINE_LENGTH + 2];
  size_t length = 0;
  bool synced = false;     // false until the first '\n': a partial first line is thrown away
  bool overflow = false;   // true while skipping the rest of a too long line

  for (;;) {
    int next = Serial2.read();
    if (next < 0) {
      vTaskDelay(pdMS_TO_TICKS(READER_IDLE_MS));
      continue;
    }
    const char c = static_cast<char>(next);
    if (c != '\n') {
      if (!synced) continue;
      if (length < sizeof line) line[length++] = c;
      else overflow = true;
      continue;
    }
    if (!synced) {
      synced = true;
      continue;
    }
    if (length > 0 && line[length - 1] == '\r') length--;
    if (overflow) countDrop(DropReason::Length);
    else handleLine(session, line, length);
    length = 0;
    overflow = false;
  }
}

}  // namespace

void startReader() {
  readingBox = xQueueCreate(1, sizeof(ReadingBox));
  configBox = xQueueCreate(1, sizeof(ConfigBox));
  Serial2.setRxBufferSize(LINK_RX_BUFFER_SIZE);
  Serial2.begin(LINK_BAUD, SERIAL_8N1, PIN_LINK_RX, PIN_LINK_TX);
  xTaskCreatePinnedToCore(readerTask, "link-reader", READER_STACK_BYTES, nullptr, READER_PRIORITY,
                          nullptr, READER_CORE);
}

bool peekReading(ReadingBox &out) { return xQueuePeek(readingBox, &out, 0) == pdTRUE; }

bool peekConfig(ConfigBox &out) { return xQueuePeek(configBox, &out, 0) == pdTRUE; }
