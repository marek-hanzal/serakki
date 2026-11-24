#pragma once

#include <cstdint>
#include <limits>

namespace serakki::slot {

    /*
     * Reusable index into the Session's storage for an Item, Space or Job.
     * Board occupancy, ownership lists and timing wheels use it to reach
     * the record directly. The Session can reuse a slot after its record retires.
     * Checkpoints carry runtime identities so restore can assign fresh slots.
     */
    using Slot = std::uint32_t;

    /*
     * Represents an absent record or the end of a list of slots. The maximum
     * Slot value is reserved so every occupied slot has a distinct index.
     */
    inline constexpr Slot kNoSlot = std::numeric_limits<Slot>::max();

} // namespace serakki::slot
