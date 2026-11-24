#include "job/fn/status.hpp"

#include "skb3-writer/fn/write.hpp"

#include <cstdint>

namespace serakki::job::skb3 {

    namespace wire = serakki::skb3;

    void status(serakki::skb3::Writer &writer, std::uint64_t remaining_ms, bool runnable) {
        wire::writer::u8(writer, !runnable ? 1U : (remaining_ms != 0 ? 2U : 3U));
    }

} // namespace serakki::job::skb3
