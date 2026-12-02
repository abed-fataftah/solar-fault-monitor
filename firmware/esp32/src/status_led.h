// Onboard LED on GPIO2 (spec 0003, AC-11): off with no WiFi, solid while the
// last post got a 2xx less than 15 s ago, otherwise a 1 Hz blink. Driven by a
// FreeRTOS software timer so it keeps blinking during a long post.
#pragma once

#include <stdint.h>

void startStatusLed();
void publishWifi(bool up);
void publishPostResult(bool ok, uint32_t nowMs);
