#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::counter::record {

    /*
     * An applied write to one Counter on an Item. Capturing both states at the
     * write keeps its value and bounds available for counter:changed even if a
     * later step changes the Counter again.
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
