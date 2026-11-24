#pragma once

#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "counter/fn/apply.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/counter.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/scratch.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/savepoint.hpp"

#include <memory>
#include <optional>
#include <span>
#include <variant>
#include <vector>

namespace serakki::production::input {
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
     * state at this pulse. A sequence of unconditional Counter adjustments
     * can write directly to the verified owner. Other effects run inside a
     * savepoint that preserves the already credited schedule on refusal.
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
        const auto &config = *session.config;
        const auto &item = config.items.entries[items.definitions[owner_slot]];
        const auto &catalog = config.outcomes;
        const auto &program = catalog.programs[item.intervals.authored[interval_index].outcome];
        if (program.fast_direct_counters) {
            const auto owner_id = items.ids[owner_slot];
            const auto entries = catalog.choices[program.choices.begin].entries;
            for (const auto &effect :
                 std::span<const serakki::outcome::Effect>(catalog.effects).subspan(entries.begin, entries.count)) {
                const auto &adjustment = std::get<serakki::outcome::Counter>(effect.operation);
                serakki::counter::apply(
                    session,
                    records,
                    owner_slot,
                    {owner_id, item.uid, adjustment.counter, adjustment.delta}
                );
            }
            return;
        }

        const auto condition = serakki::condition::live(session, owner_slot);
        if (program.available_idx != definition::kNoIndex &&
            !serakki::condition::evaluate(program.available_idx, condition, outcomes.condition).active) {
            return;
        }

        const serakki::outcome::plan::Context context{condition, *condition.origin, 0};
        auto &plan = outcomes.plan;
        serakki::outcome::plan::select(program, context, random, outcomes.condition, outcomes.selection, plan);
        if (plan.effects.empty()) {
            return;
        }

        const auto record_mark = serakki::record::mark(records);
        serakki::undo::Savepoint savepoint(session);
        try {
            if (serakki::outcome::apply(session, records, plan, random, outcomes, inputs)) {
                serakki::undo::commit(savepoint);
            } else {
                serakki::record::truncate(records, record_mark);
            }
        } catch (...) {
            serakki::record::truncate(records, record_mark);
            throw;
        }
    }

} // namespace serakki::interval
