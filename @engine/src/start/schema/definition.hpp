#pragma once

#include "clock/schema/clock.hpp"
#include "definition/schema/reference.hpp"

#include <vector>

namespace serakki::start {

    /*
     * The starting state compiled into Config. A new Session takes its clock
     * from here, and game.start uses the Space references to build its first Boards.
     */
    struct Definition {
        /* Time of day before the first Tick in a new game. */
        clock::Clock time{};

        /* Home is selected at start and used for forced return from a removed Inventory. */
        definition::Reference current_space{};

        /* Global Spaces in creation order, which determines the IDs of Spaces and their starting Items. */
        std::vector<definition::Reference> initial_spaces;
    };

} // namespace serakki::start
