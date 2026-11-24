#pragma once

#include <cstddef>
#include <cstdint>
#include <memory>

namespace serakki::skb3 {

    /*
     * Reusable reply storage owned by an engine host. Only the first size
     * bytes are part of the reply. Capacity survives between replies so a
     * write can reuse the allocation.
     */
    struct Writer {
        std::unique_ptr<std::uint8_t[]> buffer;
        std::size_t size = 0;
        std::size_t capacity = 0;
    };

} // namespace serakki::skb3
