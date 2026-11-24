#pragma once

#include <cstdint>
#include <limits>

namespace serakki::condition {

    /*
     * Absolute address in the compiled Condition catalog's instruction table.
     * Prerequisites and group evaluation use it to recover a rule's witness.
     */
    using InstructionIndex = std::uint32_t;

    /*
     * Marks a missing instruction address, such as a group that has no
     * rejected child to explain its result.
     */
    inline constexpr InstructionIndex kNoInstruction = std::numeric_limits<InstructionIndex>::max();

} // namespace serakki::condition
