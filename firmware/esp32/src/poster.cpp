#include "poster.h"

#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <string.h>

#include "body.h"
#include "config.h"
#include "limits_line.h"
#include "network.h"
#include "reader.h"
#include "secrets.h"
#include "status_led.h"

// The certificate bundle embedded by board_build.embed_files.
extern const uint8_t rootca_crt_bundle_start[] asm("_binary_data_cert_x509_crt_bundle_bin_start");

namespace {

struct FaultState {
  bool valid;
  uint8_t mask;
  uint8_t flags;
};

struct Finished {
  bool valid;
  char sessionId[9];
  uint32_t seq;
};

enum class Outcome : uint8_t { Accepted, Dropped, Retry };

// Pure: what a status code means for the reading (spec 0003 AC-10).
Outcome outcomeFor(int status) {
  if (status >= 200 && status < 300) return Outcome::Accepted;
  if (status == 401 || status == 422) return Outcome::Dropped;
  return Outcome::Retry;  // 404, 5xx, network error (negative codes)
}

bool sameState(const FaultState &a, uint8_t mask, uint8_t flags) {
  return a.valid && a.mask == mask && a.flags == flags;
}

bool isFinished(const Finished &finished, const ReadingBox &reading) {
  return finished.valid && finished.seq == reading.seq &&
         strcmp(finished.sessionId, reading.sessionId) == 0;
}

const bool useTls = strncmp(API_URL, "https://", 8) == 0;
char url[192];
WiFiClientSecure secureClient;
WiFiClient plainClient;
HTTPClient http;
char body[BODY_BUFFER_SIZE];

Finished finished = {false, {0}, 0};
FaultState lastAccepted = {false, 0, 0};
FaultState lastAttempted = {false, 0, 0};
bool hasAttempted = false;
uint32_t lastAttemptMs = 0;
bool failedSinceSuccess = true;  // the first post after boot gets the long timeout
uint32_t okCount = 0;
uint32_t failCount = 0;

void finish(const ReadingBox &reading) {
  finished.valid = true;
  finished.seq = reading.seq;
  memcpy(finished.sessionId, reading.sessionId, sizeof finished.sessionId);
}

// Posts the body. For a 2xx answer it also reads the answer (before
// http.end(), at most RESPONSE_BODY_MAX bytes) and hands back any `limits`
// in `down` (spec 0014, AC-6); otherwise `down` is NO_DOWN_LIMITS.
int send(size_t length, uint32_t timeoutMs, DownLimits &down) {
  down = NO_DOWN_LIMITS;
  http.setConnectTimeout(static_cast<int32_t>(timeoutMs));
  http.setTimeout(static_cast<uint16_t>(timeoutMs));
  WiFiClient &client = useTls ? static_cast<WiFiClient &>(secureClient) : plainClient;
  if (!http.begin(client, url)) return HTTPC_ERROR_CONNECTION_REFUSED;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  const int status = http.POST(reinterpret_cast<uint8_t *>(body), length);
  // -1 when the server gave no Content-Length (a chunked answer through a
  // proxy); parseDownLimits still drops anything over RESPONSE_BODY_MAX.
  const int size = http.getSize();
  const bool sizeOk = size < 0 || (size > 0 && static_cast<size_t>(size) <= RESPONSE_BODY_MAX);
  if (status >= 200 && status < 300 && sizeOk) {
    const String answer = http.getString();
    down = parseDownLimits(answer.c_str(), answer.length());
  }
  http.end();
  return status;
}

// Writes the `L` line on UART2 TX (GPIO 17, set up by Serial2.begin in
// reader.cpp; the reader task keeps owning receive). Under 40 bytes, so it
// fits the UART buffer and the post loop never waits on it.
void forwardLimits(const DownLimits &down) {
  char line[LIMITS_LINE_SIZE];
  const size_t length = buildLimitsLine(line, sizeof line, down);
  if (length == 0) return;
  Serial2.write(reinterpret_cast<const uint8_t *>(line), length);
  Serial2.write('\n');
  Serial.printf("L sent %s\n", line);
}

}  // namespace

void startPoster() {
  snprintf(url, sizeof url, "%s%s", API_URL, READINGS_PATH);
  if (useTls) secureClient.setCACertBundle(rootca_crt_bundle_start);
  http.setReuse(true);
}

void maybePost(uint32_t nowMs) {
  ReadingBox reading;
  if (!peekReading(reading) || isFinished(finished, reading)) return;
  if (!wifiUp() || (useTls && !timeSynced())) return;

  const bool changed = !sameState(lastAccepted, reading.mask, reading.flags) &&
                       !sameState(lastAttempted, reading.mask, reading.flags);
  const bool due = !hasAttempted || nowMs - lastAttemptMs >= POST_INTERVAL_MS;
  if (!changed && !due) return;

  ConfigBox config;
  const bool hasConfig = peekConfig(config);
  const size_t length = buildBody(body, sizeof body, reading, hasConfig ? &config : nullptr, millis());
  if (length == 0) {
    Serial.printf("POST seq=%lu skipped: body too large, dropped\n", static_cast<unsigned long>(reading.seq));
    finish(reading);
    return;
  }

  const uint32_t startMs = millis();
  DownLimits down = NO_DOWN_LIMITS;
  const int status = send(length, failedSinceSuccess ? POST_TIMEOUT_LONG_MS : POST_TIMEOUT_SHORT_MS, down);
  const uint32_t doneMs = millis();
  Serial.printf("POST seq=%lu status=%d ms=%lu %s\n", static_cast<unsigned long>(reading.seq), status,
                static_cast<unsigned long>(doneMs - startMs), body);

  hasAttempted = true;
  lastAttemptMs = doneMs;
  lastAttempted = {true, reading.mask, reading.flags};

  switch (outcomeFor(status)) {
    case Outcome::Accepted:
      lastAccepted = {true, reading.mask, reading.flags};
      finish(reading);
      failedSinceSuccess = false;
      okCount++;
      publishPostResult(true, doneMs);
      forwardLimits(down);  // only on Accepted (spec 0014, AC-6)
      break;
    case Outcome::Dropped:
      Serial.printf("POST seq=%lu dropped (status %d)\n", static_cast<unsigned long>(reading.seq), status);
      finish(reading);
      failedSinceSuccess = false;  // the server answered, so it is awake
      failCount++;
      publishPostResult(false, doneMs);
      break;
    case Outcome::Retry:
      failedSinceSuccess = true;
      failCount++;
      publishPostResult(false, doneMs);
      break;
  }
}

uint32_t postsOk() { return okCount; }

uint32_t postsFailed() { return failCount; }
