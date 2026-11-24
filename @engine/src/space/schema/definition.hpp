#pragma once

#include "board/schema/rows.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "grid-position/schema/position.hpp"
#include "space/schema/placement.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <vector>

namespace serakki::space {

    /*
     * Compiled template shared by every live Space that uses this definition.
     * It supplies Board geometry, starting Items and the default Atmosphere.
     */
    struct Definition {
        /* Authored identity used by navigation, resets and Board queries. */
        serakki::uid::Uid uid = 0;

        /* Dense index assigned by Space declaration before references are bound. */
        definition::Index index = definition::kNoIndex;

        /* Number of columns in the Board's grid, including masked cells. */
        std::uint8_t width = 0;

        /* Number of rows in the Board's grid, including masked cells. */
        std::uint8_t height = 0;

        /* One bit per enabled column. Routing and placement intersect these rows with occupancy. */
        serakki::board::Rows enabled_rows{};

        /* Enabled cells in row-major order so a random anchor index selects a stable cell. */
        std::vector<serakki::grid::Position> enabled_cells;

        /* Masked cells in authored order for the Board layout query. */
        std::vector<serakki::grid::Position> disabled_mask;

        /* Starting Items in the order in which initialization and reset issue their identities. */
        std::vector<Placement> initial_board;

        /* Resolved Atmosphere used when there is no live override. Zero UID means no default. */
        definition::Reference atmosphere{};
    };

} // namespace serakki::space
