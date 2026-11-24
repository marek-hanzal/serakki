#pragma once

#include "slot/schema/slot.hpp"
#include "space-address/schema/key.hpp"

namespace serakki::space::address {

    /*
     * One bucket of the address index. An empty bucket ends a probe, so
     * erasure must keep the remaining addresses reachable.
     */
    struct Entry {
        /* Address compared during lookup. */
        Key key{};

        /* Slot reached by this address. State validation stores a snapshot row index. */
        serakki::slot::Slot slot = 0;

        /* Whether key and slot are valid in this bucket. */
        bool occupied = false;
    };

} // namespace serakki::space::address
