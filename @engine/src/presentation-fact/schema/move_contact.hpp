#pragma once

#include "item-reference/schema/board.hpp"

namespace serakki::presentation::fact {

    /*
     * A Move contacted another actor. The captured references anchor the
     * animation even if a participant retired during the command.
     */
    struct MoveContact {
        /* Moving Item at its pre-command position. */
        serakki::item::reference::Board source{};

        /* Contacted Item at its pre-command position or at the contact cell. */
        serakki::item::reference::Board target{};
    };

} // namespace serakki::presentation::fact
