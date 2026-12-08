// Uno pins and timing (spec 0003, "Hardware and wiring" and "Uno loop").
#pragma once

#include <Arduino.h>
#include <stdint.h>

// Sensors.
constexpr uint8_t PIN_TEMP = A0;     // LM35, 10 mV per degree C
constexpr uint8_t PIN_VOLTAGE = A1;  // voltage module (30k + 7.5k, divides by 5)
constexpr uint8_t PIN_LIGHT = A2;    // LDR module AO (rises as it gets darker)
constexpr uint8_t PIN_CURRENT = A3;  // ACS712 20A, 100 mV per A
constexpr uint8_t PIN_DUST = A4;     // dust knob (potentiometer)

// Limits from the ESP32 (spec 0014): ESP32 GPIO 17 to D9, receive only
// SoftwareSerial at 9600. SoftwareSerial also needs a TX pin: D10 is unused,
// left unconnected, and never written to.
constexpr uint8_t PIN_LINK_RX_DOWN = 9;
constexpr uint8_t PIN_LINK_TX_UNUSED = 10;

// Outputs.
constexpr uint8_t PIN_FAULT_LED = 8;
constexpr uint8_t PIN_BUZZER = 7;

// Demo fault button (spec 0009): pin 6 to GND, INPUT_PULLUP, LOW when pressed.
constexpr uint8_t PIN_DEMO_BUTTON = 6;

// 16x2 LCD, 4 bit mode.
constexpr uint8_t PIN_LCD_RS = 12;
constexpr uint8_t PIN_LCD_E = 11;
constexpr uint8_t PIN_LCD_D4 = 5;
constexpr uint8_t PIN_LCD_D5 = 4;
constexpr uint8_t PIN_LCD_D6 = 3;
constexpr uint8_t PIN_LCD_D7 = 2;
constexpr uint8_t LCD_COLUMNS = 16;
constexpr uint8_t LCD_ROWS = 2;

// The buzzer from the kit is active (steady tone on DC). If the 2 s desk test
// gives only a click, set this to true and the driver uses tone() instead.
constexpr bool BUZZER_IS_PASSIVE = false;
constexpr unsigned int BUZZER_PASSIVE_HZ = 2700;

// Timing.
constexpr uint32_t SAMPLE_INTERVAL_MS = 62;   // about 16 samples per reading
constexpr uint8_t SAMPLE_COUNT_MAX = 63;      // 63 x 1023 still fits a uint16_t sum
constexpr uint32_t SERIAL_BAUD = 9600;
