#pragma once

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/counter.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/program.hpp"
#include "counter/fn/apply.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "counter/schema/value.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/schema/scratch.hpp"
#include "record/fn/append.hpp"
#include "record/fn/fill.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/reserve.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "record/schema/records.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "runtime/service/runtime.hpp"
#include "recipe/schema/recipe.hpp"
#include "definition/schema/def_ref.hpp"
#include "item/schema/definition.hpp"
#include "config/schema/slice.hpp"
#include "item/schema/catalog.hpp"

#include <optional>
#include <span>
#include <variant>
#include <vector>

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::outcome::plan {
struct Plan;
}

namespace serakki::random {
struct State;
}

namespace serakki::job {

/*
 * Completes one captured ready Job after checking the live handle and
 * owner's hold. Completion precedes its effects in the Records. A refused
 * Outcome restores the Job at zero so a later step can retry it. The
 * definition is visible to the Tick loop for inlining.
 */
inline void complete(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::random::State &random,
    serakki::job::handle::JobHandle handle,
    serakki::outcome::plan::Plan &plan,
    serakki::outcome::Scratch &outcomes,
    serakki::production::input::Scratch &inputs
) {
    const auto &items = runtime.items();
    const auto job_slot = handle.slot;
    const auto &job = runtime.jobs()[job_slot];
    if (!job.alive || job.id != handle.id) return;
    const auto owner_slot = job.owner_slot;
    if (items.hold(owner_slot) != 0) return;

    const auto &config = runtime.config();
    const auto owner_id = items.id(owner_slot);
    const auto definition_index = items.definition_index(owner_slot);
    const auto origin = items.location(owner_slot);
    const auto owner_uid = config.items.entries[definition_index].uid;
    const auto &recipe = config.recipes.entries[job.recipe_idx];
    const auto &catalog = config.outcomes;
    const auto &program = catalog.programs[recipe.outcome];
    using serakki::job::record::JobRecord;
    if (program.fast_direct_counters) {
        runtime.erase_job(job_slot);
        serakki::record::append(
            records, JobRecord{JobRecord::Kind::completed, origin.space, handle.id, owner_id, owner_uid, recipe.uid}
        );
        const auto &choice = catalog.choices[program.choices->begin];
        const auto entries = *choice.entries;
        for (const auto &effect : std::span<const serakki::outcome::Effect>(catalog.effects).subspan(
                 entries.begin, entries.count
             )) {
            const auto &adjustment = std::get<serakki::outcome::Counter>(effect.operation);
            serakki::counter::apply(
                runtime, records, owner_slot, {owner_id, owner_uid, *adjustment.counter, *adjustment.delta}
            );
        }
        return;
    }

    const auto mark = runtime.undo_mark();
    const serakki::condition::Context context{
        runtime, mark, mark, mark, owner_slot, owner_id, origin, {owner_uid, definition_index},
    };
    const serakki::outcome::plan::Context plan_context{context, origin, 0};
    const auto record_mark = serakki::record::mark(records);
    try {
        serakki::outcome::plan::select(program, plan_context, random, outcomes.condition, outcomes.selection, plan);

        serakki::runtime::undo::Savepoint savepoint(runtime);
        const auto completion = serakki::record::reserve(records);
        runtime.erase_job(job_slot);
        if (!serakki::outcome::apply(runtime, records, plan, random, outcomes, inputs)) {
            serakki::record::truncate(records, record_mark);
            return;
        }
        serakki::record::fill(
            records,
            completion,
            JobRecord{JobRecord::Kind::completed, origin.space, handle.id, owner_id, owner_uid, recipe.uid}
        );
        savepoint.commit();
    } catch (...) {
        serakki::record::truncate(records, record_mark);
        throw;
    }
}

}
