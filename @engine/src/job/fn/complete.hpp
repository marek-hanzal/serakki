#pragma once

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "counter/fn/apply.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/reference.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/lifecycle.hpp"
#include "job/schema/jobs.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/counter.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/scratch.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "record/fn/append.hpp"
#include "record/fn/fill.hpp"
#include "record/fn/mark.hpp"
#include "record/fn/reserve.hpp"
#include "record/fn/truncate.hpp"
#include "record/schema/mark.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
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
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::random::State &random,
        serakki::job::handle::JobHandle handle,
        serakki::outcome::plan::Plan &plan,
        serakki::outcome::Scratch &outcomes,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const auto job_slot = handle.slot;
        const auto &job = session.jobs.rows[job_slot];
        if (!job.alive || job.id != handle.id) {
            return;
        }
        const auto owner_slot = job.owner_slot;
        if (items.holds[owner_slot] != 0) {
            return;
        }

        const auto &config = *session.config;
        const auto owner_id = items.ids[owner_slot];
        const auto definition_index = items.definitions[owner_slot];
        const auto origin = items.locations[owner_slot];
        const auto owner_uid = config.items.entries[definition_index].uid;
        const auto &recipe = config.recipes.entries[job.recipe_idx];
        const auto &catalog = config.outcomes;
        const auto &program = catalog.programs[recipe.outcome];
        using serakki::job::record::JobRecord;
        if (program.fast_direct_counters) {
            serakki::job::erase(session, job_slot);
            serakki::record::append(
                records,
                JobRecord{JobRecord::Kind::completed, origin.space, handle.id, owner_id, owner_uid, recipe.uid}
            );
            const auto entries = catalog.choices[program.choices.begin].entries;
            for (const auto &effect :
                 std::span<const serakki::outcome::Effect>(catalog.effects).subspan(entries.begin, entries.count)) {
                const auto &adjustment = std::get<serakki::outcome::Counter>(effect.operation);
                serakki::counter::apply(
                    session,
                    records,
                    owner_slot,
                    {owner_id, owner_uid, adjustment.counter, adjustment.delta}
                );
            }
            return;
        }

        const auto mark = serakki::undo::mark(session.journal);
        const serakki::condition::Context context{
            session,
            mark,
            mark,
            mark,
            owner_slot,
            owner_id,
            origin,
            {owner_uid, definition_index},
        };
        const serakki::outcome::plan::Context plan_context{context, origin, 0};
        const auto record_mark = serakki::record::mark(records);
        try {
            serakki::outcome::plan::select(program, plan_context, random, outcomes.condition, outcomes.selection, plan);

            serakki::undo::Savepoint savepoint(session);
            const auto completion = serakki::record::reserve(records);
            serakki::job::erase(session, job_slot);
            if (!serakki::outcome::apply(session, records, plan, random, outcomes, inputs)) {
                serakki::record::truncate(records, record_mark);
                return;
            }
            serakki::record::fill(
                records,
                completion,
                JobRecord{JobRecord::Kind::completed, origin.space, handle.id, owner_id, owner_uid, recipe.uid}
            );
            serakki::undo::commit(savepoint);
        } catch (...) {
            serakki::record::truncate(records, record_mark);
            throw;
        }
    }

} // namespace serakki::job
