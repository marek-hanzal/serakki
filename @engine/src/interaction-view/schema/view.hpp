#pragma once

#include "identity/schema/identity.hpp"
#include "interaction-view/schema/invalidation.hpp"
#include "interaction-view/schema/target.hpp"
#include "item-reference/schema/board.hpp"

#include <cstdint>
#include <optional>

namespace serakki::interaction::view {

    /*
     * One host gesture tracked by Session for command admission and publication.
     */
    struct View {
        /* Host ID that routes target updates and terminal commands. */
        std::uint64_t id = 0;

        /* Exact Session hold reserving the source, cleared on invalidation. */
        serakki::identity::Identity hold = 0;

        /* Item identity, definition and Board location captured at start. */
        serakki::item::reference::Board source{};

        /* Highest accepted target revision for this gesture. */
        std::uint64_t target_rev = 0;

        /* Latest destination for the drop preview, empty when the host clears it. */
        std::optional<Target> target;

        /* Terminal reason published until the host retires the gesture. */
        Invalidation invalidated = Invalidation::none;
    };

} // namespace serakki::interaction::view
