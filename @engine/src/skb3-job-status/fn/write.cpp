#include "skb3-job-status/fn/write.hpp"

#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::skb3::job::status {

void write(Writer &writer, std::uint64_t remaining_ms, bool runnable) {
    writer::u8(writer, !runnable ? 1U : (remaining_ms != 0 ? 2U : 3U));
}

}
