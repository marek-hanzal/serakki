#pragma once

#include "board/schema/rows.hpp"
#include "grid-position/schema/position.hpp"

#include <vector>

namespace serakki::placement {

    /*
     * Reusable workspace for one placement plan. Session shares it between
     * direct spawns and Outcomes so they reuse the same position capacity.
     */
    struct Scratch {
        /*
         * Enabled, unoccupied cells on the destination Board. Choosing a cell
         * clears its bit for this plan.
         */
        board::Rows available_rows{};

        /*
         * Chosen cells in application order. The next plan clears the vector
         * and reuses its storage.
         */
        std::vector<serakki::grid::Position> positions;
    };

} // namespace serakki::placement
