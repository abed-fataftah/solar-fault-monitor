// The `L` line from the ESP32 (spec 0014, AC-7): parse and check it, purely.
//   L,1,ot=45.0,lo=2.50,sh=30*46
// Includes nothing from Arduino, so it also builds in the `native` test env.
#pragma once

#include <stdint.h>

#include "limits.h"

// True when the three adjustable limits are in the Uno's ranges and keep the
// night and bright rules apart (dk + 5 <= sh, sh + 5 < BRIGHT_PCT).
// `darkPct` is the one in use (from `limits.h`).
bool adjustableLimitsOk(float overheatC, float lowOutputW, float shadingPct, float darkPct);

// Parses one `L` line (no line ending). On success writes `active` with `ot`,
// `lo` and `sh` replaced into `out` and returns true; `panelCutV` and
// `darkPct` stay from `active`. Anything else returns false and leaves `out`
// alone: wrong type or version, bad checksum, a missing, unknown or
// non numeric key, or a value out of range.
bool parseLimitsLine(const char *line, uint8_t length, const Limits &active, Limits &out);

// Same three adjustable values (exact compare: both came through the same parse).
bool sameAdjustableLimits(const Limits &a, const Limits &b);
