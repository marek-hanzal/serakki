#pragma once

#include <cstdint>

namespace serakki::outcome {

    /*
     * The destination selected by an effect cannot receive its Item. The
     * reason distinguishes address resolution, ownership and cell capacity.
     */
    struct DestinationRefusal {
        enum class Reason : std::uint8_t { missing_owner, missing_previous, self_inventory, full };

        Reason reason = Reason::full;
    };

} // namespace serakki::outcome
