#pragma once

#include "board-location/schema/location.hpp"
#include "drop/schema/semantic_occupant.hpp"
#include "identity/schema/identity.hpp"
#include "item-reference/schema/board.hpp"

#include <optional>

namespace serakki::drop {

    /*
     * Drop from a Board gesture. Source and occupant bind identity and
     * Item definition at their observed cells.
     */
    struct SemanticCommand {
        /*
         * Hold token this Drop may release. Zero means no hold was supplied.
         */
        serakki::identity::Identity hold = 0;

        /*
         * Original Item and cell the caller intends to move.
         */
        serakki::item::reference::Board source{};

        /*
         * Board cell selected as the destination or contact.
         */
        serakki::board::location::Location target{};

        /*
         * Expected occupant, or absent when the cell should be free.
         */
        std::optional<SemanticOccupant> occupant;
    };

} // namespace serakki::drop
