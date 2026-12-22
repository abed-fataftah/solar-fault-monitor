// Calibration constants, measured once on the desk (spec 0003, "Calibration constants").
// First confirm the temperature part is an LM35: about 250 mV (raw about 51) at
// room temperature. About 750 mV would mean a TMP36 instead.
#pragma once

// Multimeter on the Uno's 5V pin, on its normal USB supply.
constexpr float ADC_VREF_V = 5.00f;

// Raw A3 average with no current flowing (panel disconnected). Measured on the
// project's ACS712 on 2026-12-22 after the rebuild from an empty board, in the
// full setup (ESP32 connected and posting): 514 to 516. Connecting the ESP32
// shifts every channel down a few counts (shared ground), so calibrate with it
// on. (Uno alone read 517 to 518; earlier 509.5 on 2026-12-19 with the old
// wiring, 515 on 2026-12-09, 510 on 2026-12-18.)
constexpr float ACS_ZERO_RAW = 515.0f;
// ACS712 20A: 100 mV per A.
constexpr float ACS_V_PER_A = 0.100f;
// Readings within this many counts of zero show as 0 A.
constexpr float ACS_DEADBAND_RAW = 1.5f;

// Raw A2 with the LDR fully covered, and under the light you will demo in.
constexpr float LIGHT_RAW_DARK = 1000.0f;
constexpr float LIGHT_RAW_BRIGHT = 100.0f;

// Only change if the voltage module's resistors are not 30k and 7.5k.
constexpr float VOLT_DIVIDER = 5.0f;

static_assert(LIGHT_RAW_DARK > LIGHT_RAW_BRIGHT, "LIGHT_RAW_DARK must be above LIGHT_RAW_BRIGHT");
