#pragma once

#include <cstdint>

namespace serakki::skb3 {
struct Writer;
}

namespace serakki::skb3::job::status {

/*
 * Writes the status byte of an existing Job shared by Detail and Studio.
 * Run while refusal takes precedence even when the Job is already due.
 */
void write(Writer &writer, std::uint64_t remaining_ms, bool runnable);

}
