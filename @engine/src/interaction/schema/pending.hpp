#pragma once

#include "interaction-view/schema/view.hpp"

#include <cstdint>
#include <optional>

namespace serakki::interaction {

    /*
     * Gesture changes staged by one command. Session settles them alongside
     * the Session transaction so a tentative hold and its view agree.
     */
    struct Pending {
        /*
         * Gesture ID to retire once the command settles, including when a
         * failed command restores the hold that cleanup needs to release.
         */
        std::optional<std::uint64_t> retire;

        /*
         * Gesture and hold to publish after commit. Publishing this start
         * clears its scheduled retirement.
         */
        std::optional<view::View> start;
    };

} // namespace serakki::interaction
