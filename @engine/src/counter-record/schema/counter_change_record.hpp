#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::counter::record {

    /*
     * An applied write to one Counter on an Item, with both states captured at
     * the write so a later step changing the Counter again leaves them intact.
     */
    struct CounterChangeRecord {
        /* Session Item identity and the Item and Counter definition UIDs. */
        serakki::identity::Identity item = 0;
        serakki::uid::Uid item_uid = 0;
        serakki::uid::Uid counter_uid = 0;

        /* Counter state immediately before and after this write. */
        serakki::counter::state::CounterState previous{};
        serakki::counter::state::CounterState state{};
    };

} // namespace serakki::counter::record
