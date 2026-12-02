// Uno sketch. Move the Tinkercad sketch here (sensors on A0 to A4,
// fault LED on pin 8, 16x2 LCD on pins 12, 11, 5, 4, 3, 2).
// The serial message to the ESP32 is designed in feature 3 and built in feature 5.
#include <Arduino.h>
#include "protocol.h"

void setup() {
  Serial.begin(9600);
}

void loop() {
}
