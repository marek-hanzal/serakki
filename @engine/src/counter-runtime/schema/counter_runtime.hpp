#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "definition/schema/index.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::counter::runtime {

    /*
     * One Counter on a live Item. The UID identifies it in a snapshot and the
     * compiled index lets rules find it without resolving the UID each time.
     * An unknown Counter kept from saved state has no compiled index.
     */
    struct CounterRuntime {
        serakki::uid::Uid uid = 0;
        definition::Index definition_index = definition::kNoIndex;
        serakki::counter::state::CounterState state{};
    };

} // namespace serakki::counter::runtime
