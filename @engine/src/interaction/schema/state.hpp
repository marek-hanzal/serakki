#pragma once

#include "interaction-view/schema/view.hpp"

#include <cstdint>
#include <optional>

namespace serakki::interaction {

    /*
     * Session state for host gestures. Command settlement updates the active
     * view after committing the corresponding Session hold changes.
     */
    struct State {
        /* The current gesture, including an invalidated view awaiting retirement. */
        std::optional<view::View> active;

        /* Start requests at or below this host ID are ignored. */
        std::optional<std::uint64_t> retired_through;
    };

} // namespace serakki::interaction
