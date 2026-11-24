#pragma once

#include "drop/schema/ignored.hpp"
#include "drop/schema/interacted.hpp"
#include "drop/schema/moved.hpp"
#include "drop/schema/rejected.hpp"
#include "drop/schema/swapped.hpp"

#include <variant>

namespace serakki::drop {

    /*
     * Settled Drop outcome used by the command reply. Each alternative carries
     * the identities and Board changes that belong to that decision.
     */
    using Result = std::variant<Moved, Swapped, Interacted, Ignored, Rejected>;

} // namespace serakki::drop
