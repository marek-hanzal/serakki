#pragma once

#include <cstdint>
#include <limits>

namespace serakki::condition {

    /*
     * Zero-based position in an authored rule group. A root leaf uses zero.
     * The group UID and this position let the host resolve a Condition witness.
     */
    using RuleIndex = std::uint32_t;

    /*
     * A witness with no selected rule carries this reserved value. An
     * authored rule position always has a different value.
     */
    inline constexpr RuleIndex kNoRule = std::numeric_limits<RuleIndex>::max();

} // namespace serakki::condition
