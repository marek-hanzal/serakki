#pragma once

#include <cstddef>
#include <cstdint>

namespace serakki::vector {

    /*
     * The memory for one Vector's elements. Inline storage and the pointer to an
     * allocated array share the same bytes, so the heap path costs no extra space
     * in each Item slot.
     */
    template <typename Value, std::uint32_t InlineCapacity> union Storage {
        /* Raw, aligned storage for implicit-lifetime elements within the Vector. */
        alignas(Value) std::byte inline_bytes[sizeof(Value) * InlineCapacity];

        /* The owned element array when capacity exceeds InlineCapacity. */
        Value *heap;
    };

} // namespace serakki::vector
