// Posting state machine (spec 0003, "Posting state machine"; spec 0001 posting
// rules). Posts only the newest reading, never a finished one, every 5 s, and
// right away when the fault state changes.
#pragma once

#include <stdint.h>

void startPoster();

// Call on every pass of loop(). Blocks while a post is in flight (up to 65 s
// on a cold server); the reader task and the LED timer keep running.
void maybePost(uint32_t nowMs);

uint32_t postsOk();
uint32_t postsFailed();
