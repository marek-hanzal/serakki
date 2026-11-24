#pragma once

#include "interval/schema/definition.hpp"

#include <cstdint>
#include <vector>

namespace serakki::interval {

    /*
     * Compiled Intervals for one Item definition. The two orders let Tick
     * resolve simultaneous pulses as authored and checkpoint phases follow UIDs.
     */
    struct Definitions {
        /* Tick visits simultaneous pulses in this authored order. */
        std::vector<Definition> authored;

        /*
         * Indices into authored in ascending UID order. Position in this list
         * is the deadline slot used by a live Item's schedule and undo.
         */
        std::vector<std::uint32_t> by_uid;
    };

} // namespace serakki::interval
