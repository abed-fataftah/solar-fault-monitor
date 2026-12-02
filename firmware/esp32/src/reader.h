// The serial reader task and its two one slot mailboxes (spec 0003, "ESP32
// structure"). The task owns the line buffer, the session and the gap
// tracking; the main loop only peeks the boxes and reads the counters.
#pragma once

#include <atomic>
#include <stdint.h>

#include "line_check.h"
#include "protocol.h"

struct ReadingBox {
  char text[MAX_LINE_LENGTH + 1];
  uint32_t arrivedMs;
  uint32_t seq;
  uint8_t flags;
  uint8_t mask;
  char sessionId[9];
};

struct ConfigBox {
  char text[MAX_LINE_LENGTH + 1];
};

struct LinkCounters {
  std::atomic<uint32_t> rx{0};        // valid lines, all sessions
  std::atomic<uint32_t> gaps{0};      // sum of seq - lastSeq - 1, all sessions
  std::atomic<uint32_t> comments{0};
  std::atomic<uint32_t> drops[DROP_REASON_COUNT];
  // Current session, for AC-6: sessionRx == lastSeq - firstSeq + 1.
  std::atomic<uint32_t> sessionRx{0};
  std::atomic<uint32_t> firstSeq{0};
  std::atomic<uint32_t> lastSeq{0};
};

extern LinkCounters linkCounters;

// Starts Serial2 and the reader task. Call once from setup().
void startReader();

// Copy the newest reading or config line; false when none has arrived yet.
bool peekReading(ReadingBox &out);
bool peekConfig(ConfigBox &out);
