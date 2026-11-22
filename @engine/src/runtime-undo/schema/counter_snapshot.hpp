#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::runtime::undo {

/*
 * Captures insertion or removal of a Counter during rewind. The prior field
 * presence distinguishes an Item with an empty Counter set from an Item
 * without that field in its saved state.
 */
struct CounterSnapshot {
    serakki::uid::Uid uid = 0;
    neon::DefIdx definition_index = neon::kNoDef;
    serakki::counter::state::CounterState state{};
    bool present = false;
    bool old_has_counters = false;
};

}
