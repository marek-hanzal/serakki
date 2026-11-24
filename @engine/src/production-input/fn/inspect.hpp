#pragma once

#include "production-input/schema/availability.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::recipe {
    struct Recipe;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production::input {

    struct Scratch;

    /*
     * Gives Detail and Studio an owned availability result per authored input.
     * Counts use the same assignment as payment, even when only a partial
     * assignment is possible.
     */
    [[nodiscard]] std::vector<Availability> inspect(
        const serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        const serakki::recipe::Recipe &recipe,
        Scratch &scratch
    );

} // namespace serakki::production::input
