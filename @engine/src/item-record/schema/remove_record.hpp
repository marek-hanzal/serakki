#pragma once

#include <cstdint>

namespace serakki::item::record {

    /*
     * Records one Item retired from World. Its captured ItemState supplies the
     * removal event and lets a watched Detail find a successor in the last
     * occupied cell or show the retired Item's identity and Counters.
     */
    struct RemoveRecord {
        /* Index of the ItemState in the same command's Records. */
        std::uint32_t capture = 0;
    };

} // namespace serakki::item::record
