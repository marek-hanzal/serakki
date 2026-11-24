#pragma once

#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "counter/fn/apply.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/counter.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/program.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <memory>
#include <span>
#include <variant>
#include <vector>

namespace serakki::record {
    struct Records;
}

namespace serakki::outcome {

    /*
     * Applies a Program marked fast_direct_counters in authored order.
     * Runs inside the Tick transaction after the live owner and its hold have
     * been checked.
     * Tick reaches the loop for every eligible Job or pulse, so keep it inline.
     */
    [[gnu::always_inline]] inline void apply_counters(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::slot::Slot owner_slot,
        serakki::identity::Identity owner_id,
        serakki::uid::Uid owner_uid,
        const Program &program
    ) {
        const auto &catalog = session.config->outcomes;
        const auto entries = catalog.choices[program.choices.begin].entries;
        for (const auto &effect : std::span<const Effect>(catalog.effects).subspan(entries.begin, entries.count)) {
            const auto &adjustment = std::get<Counter>(effect.operation);
            serakki::counter::apply(
                session,
                records,
                owner_slot,
                {owner_id, owner_uid, adjustment.counter, adjustment.delta}
            );
        }
    }

} // namespace serakki::outcome
