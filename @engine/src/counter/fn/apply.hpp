#pragma once

#include "counter-state/schema/counter_state.hpp"
#include "counter/schema/value.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"

#include <optional>
#include <utility>

namespace serakki::counter {

/*
 * Applies a Counter delta to an admitted live owner slot. The caller
 * verifies Self and its hold before writing. Runtime applies the current
 * bounds and journals the change. The Record carries the selected
 * identities and both states when the value changes.
 * Hot Outcome paths call this per Counter, so the definition is visible
 * at the call sites for inlining.
 */
inline void apply(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::slot::Slot owner_slot,
    const serakki::outcome::plan::Counter &effect
) {
    const auto change = runtime.apply_counter_delta(owner_slot, effect.counter.idx, effect.delta);
    if (!change || change->first == change->second) return;

    const auto &[previous, current] = *change;
    serakki::record::append(records, serakki::counter::record::CounterChangeRecord{
        effect.owner_id, effect.owner_uid, effect.counter.uid, previous, current,
    });
}

}
