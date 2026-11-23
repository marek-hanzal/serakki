#include "outcome/fn/attempt.hpp"

#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/counter.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/program.hpp"
#include "counter/fn/apply.hpp"
#include "counter/schema/value.hpp"
#include "kernel/types.hpp"
#include "outcome-plan/fn/require.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/fn/held.hpp"
#include "outcome/schema/scratch.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "space/fn/find.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "runtime/service/runtime.hpp"
#include "definition/schema/def_ref.hpp"
#include "item/schema/definition.hpp"
#include "config/schema/slice.hpp"
#include "item/schema/catalog.hpp"

#include <cstdint>
#include <expected>
#include <span>
#include <variant>
#include <vector>

namespace serakki::outcome {

neon::OutcomeStatus attempt(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    std::uint32_t program_idx,
    const plan::Context &context,
    serakki::random::State &random,
    Scratch &scratch,
    serakki::production::input::Scratch &inputs
) {
    const auto &config = runtime.config();
    const auto &catalog = config.outcomes;
    const auto &program = catalog.programs[program_idx];
    const auto &condition = context.condition;
    if (program.fast_direct_counters && condition.self_slot != neon::kNoSlot &&
        condition.self_mark == runtime.undo_mark() && condition.subject_id != 0 &&
        runtime.items().ids[condition.self_slot] == condition.subject_id) {
        const auto owner_slot = condition.self_slot;
        if (runtime.items().holds[owner_slot] != 0) return std::unexpected(held(condition.subject_id));
        const auto owner_uid = config.items.entries[runtime.items().definitions[owner_slot]].uid;
        const auto &choice = catalog.choices[program.choices->begin];
        const auto entries = *choice.entries;
        for (const auto &effect : std::span<const Effect>(catalog.effects).subspan(
                 entries.begin, entries.count
             )) {
            const auto &adjustment = std::get<Counter>(effect.operation);
            serakki::counter::apply(
                runtime, records, owner_slot, {condition.subject_id, owner_uid, *adjustment.counter, *adjustment.delta}
            );
        }
        return {};
    }

    const auto availability = plan::require(program.available);
    if (availability.uid != 0 && !serakki::condition::evaluate(availability, condition, scratch.condition).active)
        return {};

    auto &selected = scratch.attempt_plan;
    plan::select(program, context, random, scratch.condition, scratch.selection, selected);
    if (selected.effects.empty()) return {};

    /* A direct sequence can only change the Counters of one verified Self. */
    if (program.fast_direct_counters) {
        if (serakki::space::find(runtime.spaces(), selected.origin.space) == neon::kNoSlot) return {};
        const auto owner_slot = serakki::item::find(runtime.items(), selected.origin_item);
        if (owner_slot == neon::kNoSlot || runtime.items().definitions[owner_slot] != selected.owner_def.idx)
            return {};
        if (runtime.items().holds[owner_slot] != 0) return std::unexpected(held(selected.origin_item));
        for (const auto &effect : selected.effects) {
            serakki::counter::apply(runtime, records, owner_slot, std::get<plan::Counter>(effect));
        }
        return {};
    }

    const auto record_mark = serakki::record::mark(records);
    serakki::runtime::undo::Savepoint savepoint(runtime);
    try {
        auto status = apply(runtime, records, selected, random, scratch, inputs);
        if (status) {
            savepoint.commit();
        } else {
            serakki::record::truncate(records, record_mark);
        }
        return status;
    } catch (...) {
        serakki::record::truncate(records, record_mark);
        throw;
    }
}

}
