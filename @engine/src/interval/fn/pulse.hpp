#pragma once

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome/fn/attempt.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "undo/fn/journal.hpp"

#include <memory>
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
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::random::State &random,
        serakki::slot::Slot owner_slot,
        definition::Index interval_index,
        serakki::outcome::Scratch &outcomes,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const auto definition_index = items.definitions[owner_slot];
        const auto &definition = session.config->items.entries[definition_index];
        const auto origin = items.locations[owner_slot];
        const auto mark = serakki::undo::mark(session.journal);
        const serakki::condition::Context context{
            session,
            mark,
            mark,
            mark,
            owner_slot,
            items.ids[owner_slot],
            origin,
            {definition.uid, definition_index},
        };
        const serakki::outcome::plan::Context plan_context{context, origin, 0};
        (void)serakki::outcome::attempt(
            session,
            records,
            definition.intervals.authored[interval_index].outcome,
            plan_context,
            random,
            outcomes,
            inputs
        );
    }

} // namespace serakki::interval
