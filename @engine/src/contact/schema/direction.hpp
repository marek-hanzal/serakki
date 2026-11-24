#pragma once

#include <cstdint>

namespace serakki::contact {

    /*
     * Which participant owns the rule. Apply belongs to the source. Receive
     * belongs to the target. The owner's Outcome branch executes first.
     */
    enum class Direction : std::uint8_t { apply, receive };

} // namespace serakki::contact
