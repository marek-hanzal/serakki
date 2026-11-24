#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::recipe {
    struct Recipe;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production::input {

    struct Scratch;

    /*
     * Reports whether all of a Recipe's material inputs can be filled together.
     * A single input only needs a bounded count, while overlapping inputs need
     * a disjoint assignment.
     */
    [[nodiscard]] bool ready(
        const serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        const serakki::recipe::Recipe &recipe,
        Scratch &scratch
    );

} // namespace serakki::production::input
