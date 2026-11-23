#pragma once

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "config/schema/config.hpp"
#include "kernel/types.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome/fn/attempt.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "definition/schema/def_ref.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <optional>
#include <vector>

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::outcome {
struct Scratch;
}

namespace serakki::random {
struct State;
}

namespace serakki::record {
struct Records;
}

namespace serakki::interval {

/*
 * Attempts one credited pulse on its live, unheld owner. Gates use the
 * state at this pulse. Refusal rolls back the Outcome as the schedule has
 * already spent the pulse. The definition is visible to the Tick loop
 * for inlining.
 */
inline void pulse(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::random::State &random,
    serakki::slot::Slot owner_slot,
    neon::DefIdx interval_index,
    serakki::outcome::Scratch &outcomes,
    serakki::production::input::Scratch &inputs
) {
    const auto &items = runtime.items();
    const auto definition_index = items.definition_index(owner_slot);
    const auto &definition = runtime.config().items.entries[definition_index];
    const auto origin = items.location(owner_slot);
    const auto mark = runtime.undo_mark();
    const serakki::condition::Context context{
        runtime, mark, mark, mark, owner_slot, items.id(owner_slot), origin, {definition.uid, definition_index},
    };
    const serakki::outcome::plan::Context plan_context{context, origin, 0};
    (void)serakki::outcome::attempt(
        runtime, records, definition.intervals.authored[interval_index].outcome, plan_context, random, outcomes, inputs
    );
}

}
