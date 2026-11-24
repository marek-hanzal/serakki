#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::item {
    struct Items;
}

namespace serakki::presentation {

    struct Command;
    struct Delta;
    struct Scratch;
    struct State;

    /*
     * Adds ordered cosmetic facts for the observed Space using the origins
     * gathered during preparation. Overflow requests a new baseline.
     */
    void collect(
        const State &state,
        const serakki::item::Items &items,
        serakki::identity::Identity space,
        const Command &command,
        Scratch &scratch,
        Delta &delta
    );

} // namespace serakki::presentation
