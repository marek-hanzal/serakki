#pragma once

#include <cstdint>

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::job::skb3 {

    /*
     * Writes the status byte of an existing Job shared by Detail and Studio.
     * Run while refusal takes precedence even when the Job is already due.
     */
    void status(serakki::skb3::Writer &writer, std::uint64_t remaining_ms, bool runnable);

} // namespace serakki::job::skb3
