// Builds the POST /api/readings body (spec 0002 "HTTPS body", ReadingPostSchema).
// Pure: the number fields are copied from the line text unchanged, so 12.38
// stays 12.38, and each fault age gets the time the ESP32 held the line.
#pragma once

#include <stddef.h>
#include <stdint.h>

#include "reader.h"

constexpr size_t BODY_BUFFER_SIZE = 1024;

// `config` may be null (no C line yet: `limits` is left out). Returns the
// body length, or 0 if it did not fit.
size_t buildBody(char *out, size_t outSize, const ReadingBox &reading, const ConfigBox *config,
                 uint32_t nowMs);
