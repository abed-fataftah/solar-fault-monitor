#include "faults.h"

// No fault rules yet. Feature 6 adds overheat (with hysteresis and a minimum
// open time of at least 10 s), features 9 and 10 add the rest.
FaultState faultMask(const Readings &readings, const Limits &limits, uint32_t nowMs) {
  (void)readings;
  (void)limits;
  (void)nowMs;
  return NO_FAULTS;
}
