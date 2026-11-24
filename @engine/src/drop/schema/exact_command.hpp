#pragma once

#include "board-location/schema/location.hpp"
#include "drop/schema/exact_occupant.hpp"
#include "drop/schema/exact_source.hpp"
#include "identity/schema/identity.hpp"

#include <optional>

namespace serakki::drop {

    /*
     * Drop with exact Item revisions. Used by callers that require both
     * participants to still match a specific observation.
     */
    struct ExactCommand {
        /*
         * Hold token this Drop may release. Zero means no hold was supplied.
         */
        serakki::identity::Identity hold = 0;

        /*
         * Original Item and cell the caller intends to move.
         */
        ExactSource source{};

        /*
         * Board cell selected as the destination or contact.
         */
        serakki::board::location::Location target{};

        /*
         * Expected occupant, or absent when the cell should be free.
         */
        std::optional<ExactOccupant> occupant;
    };

} // namespace serakki::drop
