#pragma once

#include <cstdint>

namespace serakki::contact {

    /*
     * The winning header for an ordered pair of Item definitions. Apply selects
     * a rule on the source and Receive selects one on the target.
     */
    struct Match {
        enum class Kind : std::uint8_t { none, apply, receive };

        /* Which participant owns the matching rule, or none when both lists miss. */
        Kind kind = Kind::none;

        /* Position in that participant's authored rules, used for a matching kind. */
        std::uint32_t rule_index = 0;
    };

} // namespace serakki::contact
