#ifdef LINK_SELF_TEST

#include "selftest.h"

#include <avr/pgmspace.h>
#include <string.h>

#include "protocol.h"

namespace {

// Spec 0002 golden examples (also packages/shared/src/serial/fixtures.ts).
const char LINE_NORMAL[] PROGMEM = "R,1,1234,0,0,12.41,0.832,31.5,78,12,512,300,180,800,120,*66";
const char LINE_CONFIG[] PROGMEM = "C,1,ot=60.0,pc=1.00,lo=2.50,sh=30,dk=10*4C";
const char LINE_OVERHEAT[] PROGMEM = "R,1,1240,0,1,12.38,0.815,64.2,80,12,511,295,215,820,120,1840*61";
const char LINE_DEMO[] PROGMEM = "R,1,1300,2,9,0.42,0.010,61.0,24,12,17,4,212,240,120,5200:900*6F";
// The normal golden line with the dust raw count changed (120 to 121): bad checksum.
const char LINE_BAD_CHECKSUM[] PROGMEM = "R,1,1234,0,0,12.41,0.832,31.5,78,12,512,300,180,800,121,*66";
const char LINE_COMMENT[] PROGMEM = "# selftest: golden lines sent, normal readings follow";

const char *const LINES[SELFTEST_LINE_COUNT] PROGMEM = {
    LINE_NORMAL, LINE_CONFIG, LINE_OVERHEAT, LINE_DEMO, LINE_BAD_CHECKSUM, LINE_COMMENT,
};

constexpr uint32_t DEMO_EVERY_MS = 60000UL;
constexpr uint32_t DEMO_FOR_MS = 10000UL;

}  // namespace

uint8_t selftestLine(char *out, uint8_t index) {
  const char *line = reinterpret_cast<const char *>(pgm_read_ptr(&LINES[index]));
  strncpy_P(out, line, MAX_LINE_LENGTH);
  out[MAX_LINE_LENGTH] = '\0';
  return static_cast<uint8_t>(strlen(out));
}

FaultState selftestDemoOverlay(FaultState faults, uint32_t runMs) {
  if (runMs < DEMO_EVERY_MS) return faults;
  const uint32_t intoWindow = runMs % DEMO_EVERY_MS;
  if (intoWindow >= DEMO_FOR_MS) return faults;
  FaultState next = faults;
  next.mask |= FAULT_BIT_OVERHEAT;
  next.flags |= FLAG_BIT_DEMO;
  next.agesMs[FAULT_INDEX_OVERHEAT] = intoWindow;
  return next;
}

#endif  // LINK_SELF_TEST
