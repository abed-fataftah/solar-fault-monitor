// Builds the serial lines in spec 0002's format into one caller buffer:
//   R,1,<seq>,<flags>,<mask>,<V>,<A>,<T>,<L>,<D>,<rawV>,<rawA>,<rawT>,<rawL>,<rawD>,<ages>*<CS>
//   C,1,ot=..,pc=..,lo=..,sh=..,dk=..*<CS>
// No line ending is written; the caller sends '\n'.
#pragma once

#include <stdint.h>

#include "faults.h"
#include "limits.h"

constexpr uint8_t LINE_BUFFER_SIZE = 161;  // 160 characters plus the terminator

struct RawCounts {
  uint16_t voltage;
  uint16_t current;
  uint16_t temp;
  uint16_t light;
  uint16_t dust;
};

struct ReadingLineInput {
  uint32_t seq;
  FaultState faults;
  Readings values;  // already converted and clamped
  RawCounts raw;
};

// Both return the line length (without the terminator).
uint8_t buildReadingLine(char *out, const ReadingLineInput &input);
uint8_t buildConfigLine(char *out, const Limits &limits);
