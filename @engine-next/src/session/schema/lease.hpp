#pragma once

#include "apply/fn/reference.hpp"

#include <cstdint>
#include <optional>

namespace serakki::inline next {
    // The one interaction a player holds: the Item lifted as they saw it and the
    // hold that pins it, the target they point at, and why it stopped being
    // usable. It lives in the session only, never in a save.
    struct Lease {
        enum class Invalidated : std::uint8_t { none, unavailable, moved };
        std::uint64_t id = 0, target_revision = 0;
        ItemReference source;
        Identity hold = 0;
        std::optional<Location> target;
        std::optional<ItemReference> occupant;
        Invalidated invalidated = Invalidated::none;
    };
} // namespace serakki::inline next
