// The two LCD lines (spec 0003, "LCD layout"). Pure formatting: each line is
// built in a char[17], padded with spaces to 16 and cut at 16.
//   line 1: <V>V <A>A <W>W        e.g. "12.4V 0.83A 10W"
//   line 2: <T>C L<l>% D<d>%      e.g. "31C L78% D12%"
#pragma once

#include "faults.h"
#include "pins.h"

constexpr uint8_t LCD_LINE_SIZE = LCD_COLUMNS + 1;

void formatLcdLine1(char *out, const Readings &values);
void formatLcdLine2(char *out, const Readings &values);
