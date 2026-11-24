#pragma once

#include "grid-position/schema/position.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::board::view {

    /*
     * One visible Item in a Board projection.
     * Its position and Material are resolved at the observed sequence.
     */
    struct Actor {
        serakki::identity::Identity id = 0;
        serakki::uid::Uid item_uid = 0;
        serakki::uid::Uid material_uid = 0;
        serakki::grid::Position position{};
        /*
         * Timings for the Board's Job progress bar. A zero duration omits
         * the progress fields from the projection.
         */
        std::uint64_t remaining_ms = 0;
        std::uint64_t duration_ms = 0;
        bool running = false;
        bool shortcut = false;
    };

} // namespace serakki::board::view
