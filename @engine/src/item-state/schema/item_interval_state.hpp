#pragma once

#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::item::state {

    /**
     * Progress of one recurring Interval on an Item. Restore starts its timer
     * from the remaining simulation time saved for that Interval.
     */
    struct ItemIntervalState {
        /**
         * UID of the Interval in the Item's definition. Restore uses it to find
         * the corresponding timer on the live Item.
         */
        serakki::uid::Uid uid = 0;

        /**
         * Simulation milliseconds remaining until the next firing. Admission
         * requires a positive value within the authored period.
         */
        std::uint64_t remaining_ms = 0;
    };

} // namespace serakki::item::state
