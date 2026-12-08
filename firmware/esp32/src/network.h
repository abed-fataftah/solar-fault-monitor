// WiFi (two networks, retry every 5 s, restart after 5 minutes down) and
// SNTP time (spec 0003, "WiFi and time").
#pragma once

#include <stdint.h>

void startNetwork();

// Call on every pass of loop(). May block up to 5 s while reconnecting
// (the reader task and the LED timer keep running).
void maintainNetwork(uint32_t nowMs);

bool wifiUp();
bool timeSynced();
