#include "network.h"

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiMulti.h>
#include <time.h>

#include "config.h"
#include "secrets.h"
#include "status_led.h"

namespace {

WiFiMulti wifiMulti;
bool wasUp = false;
bool timeStarted = false;
bool timeIsSynced = false;
uint32_t downSinceMs = 0;
uint32_t lastTryMs = 0;
bool triedOnce = false;

void onUp() {
  Serial.printf("WIFI up %s %s\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str());
  if (!timeStarted) {
    configTime(0, 0, "pool.ntp.org", "time.google.com");
    timeStarted = true;
  }
}

}  // namespace

void startNetwork() {
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  wifiMulti.addAP(WIFI_SSID_1, WIFI_PASSWORD_1);
  if (WIFI_SSID_2[0] != '\0') wifiMulti.addAP(WIFI_SSID_2, WIFI_PASSWORD_2);
  if (WIFI_SSID_3[0] != '\0') wifiMulti.addAP(WIFI_SSID_3, WIFI_PASSWORD_3);
  downSinceMs = millis();
}

void maintainNetwork(uint32_t nowMs) {
  bool up = WiFi.status() == WL_CONNECTED;
  if (!up && (!triedOnce || nowMs - lastTryMs >= WIFI_RETRY_MS)) {
    triedOnce = true;
    up = wifiMulti.run(WIFI_RETRY_MS) == WL_CONNECTED;
    lastTryMs = millis();
  }

  if (up && !wasUp) onUp();
  if (!up && wasUp) {
    Serial.println("WIFI down");
    downSinceMs = nowMs;
  }
  wasUp = up;
  publishWifi(up);

  if (!up && millis() - downSinceMs >= WIFI_RESTART_AFTER_MS) {
    Serial.println("WIFI down for 5 minutes, restarting");
    Serial.flush();
    ESP.restart();
  }

  if (timeStarted && !timeIsSynced && time(nullptr) > TIME_VALID_AFTER) {
    timeIsSynced = true;
    Serial.println("TIME synced");
  }
}

bool wifiUp() { return wasUp; }

bool timeSynced() { return timeIsSynced; }
