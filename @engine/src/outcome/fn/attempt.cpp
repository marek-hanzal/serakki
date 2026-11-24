#include "outcome/fn/attempt.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "counter/fn/apply.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "item/fn/find.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/counter.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/program_index.hpp"
#include "outcome/schema/refusal.hpp"
#include "outcome/schema/scratch.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space/fn/find.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/savepoint.hpp"

#include <expected>
#include <memory>
#include <span>
#include <vector>

namespace serakki::outcome {

    Status attempt(
        serakki::session::Session &session,
        serakki::record::Records &records,
        ProgramIndex program_index,
        const plan::Context &context,
        serakki::random::State &random,
        Scratch &scratch,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &config = *session.config;
        const auto &catalog = config.outcomes;
        const auto &program = catalog.programs[program_index];
        const auto &condition = context.condition;
        if (program.fast_direct_counters && condition.self_slot != slot::kNoSlot &&
            condition.self_mark == serakki::undo::mark(session.journal) && condition.subject_id != 0 &&
            session.items.ids[condition.self_slot] == condition.subject_id) {
            const auto owner_slot = condition.self_slot;
            if (session.items.holds[owner_slot] != 0) {
                return std::unexpected(held(condition.subject_id));
            }
            const auto owner_uid = config.items.entries[session.items.definitions[owner_slot]].uid;
            const auto entries = catalog.choices[program.choices.begin].entries;
            for (const auto &effect : std::span<const Effect>(catalog.effects).subspan(entries.begin, entries.count)) {
                const auto &adjustment = std::get<Counter>(effect.operation);
                serakki::counter::apply(
                    session,
                    records,
                    owner_slot,
                    {condition.subject_id, owner_uid, adjustment.counter, adjustment.delta}
                );
            }
            return {};
        }

        if (program.available_idx != definition::kNoIndex &&
            !serakki::condition::evaluate(program.available_idx, condition, scratch.condition).active) {
            return {};
        }

        auto &selected = scratch.attempt_plan;
        plan::select(program, context, random, scratch.condition, scratch.selection, selected);
        if (selected.effects.empty()) {
            return {};
        }

        /* A direct sequence can only change the Counters of one verified Self. */
        if (program.fast_direct_counters) {
            if (serakki::space::find(session.spaces, selected.origin.space) == slot::kNoSlot) {
                return {};
            }
            const auto owner_slot = serakki::item::find(session.items, selected.origin_item);
            if (owner_slot == slot::kNoSlot || session.items.definitions[owner_slot] != selected.owner_def.index) {
                return {};
            }
            if (session.items.holds[owner_slot] != 0) {
                return std::unexpected(held(selected.origin_item));
            }
            for (const auto &effect : selected.effects) {
                serakki::counter::apply(session, records, owner_slot, std::get<plan::Counter>(effect));
            }
            return {};
        }

        const auto record_mark = serakki::record::mark(records);
        serakki::undo::Savepoint savepoint(session);
        try {
            auto status = apply(session, records, selected, random, scratch, inputs);
            if (status) {
                serakki::undo::commit(savepoint);
            } else {
                serakki::record::truncate(records, record_mark);
            }
            return status;
        } catch (...) {
            serakki::record::truncate(records, record_mark);
            throw;
        }
    }

} // namespace serakki::outcome
