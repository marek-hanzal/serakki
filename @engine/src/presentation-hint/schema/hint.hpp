#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::presentation::fact {
    struct Fact;
    struct Origin;
} // namespace serakki::presentation::fact

namespace serakki::presentation::hint {

    /*
     * One fact eligible for the current publication. It borrows a pending
     * Fact and the visible placement origin, if any, until the read ends.
     * Materials come from the current or previously observed Board.
     */
    struct Hint {
        const serakki::presentation::fact::Fact &fact;

        /* Material of a Move source or placed Item, when the payload uses one. */
        serakki::uid::Uid source_material;

        /* Material of a Move contact's target. */
        serakki::uid::Uid target_material;

        /* Captured placement origin when visible in this observation. */
        const serakki::presentation::fact::Origin *origin;
    };

} // namespace serakki::presentation::hint
