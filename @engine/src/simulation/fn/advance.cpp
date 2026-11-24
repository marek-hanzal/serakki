#include "simulation/fn/advance.hpp"
#include "atmosphere/fn/override.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "interval/fn/pulse.hpp"
#include "interval/fn/schedule.hpp"
#include "item-handle/fn/live.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/complete.hpp"
#include "job/fn/schedule.hpp"
#include "job/schema/jobs.hpp"
#include "outcome/schema/scratch.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "simulation/fn/step.hpp"
#include "simulation/schema/scratch.hpp"
#include "slot/schema/slot.hpp"
#include "space-navigation/fn/history.hpp"
#include "undo/fn/journal.hpp"

#include <algorithm>
#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <vector>

namespace serakki::simulation {

    void advance(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::random::State &random,
        std::uint64_t steps,
        Scratch &scratch,
        serakki::outcome::Scratch &outcomes,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &config = *session.config;
        const auto &recipes = config.recipes.entries;
        const auto &jobs = session.jobs;
        const auto &items = session.items;
        for (std::uint64_t step = 0; step < steps; ++step) {
            const auto previous_space = session.header.current_space;
            const auto cutoff = serakki::simulation::begin_step(session);

            /* Freeze Run while before any Job completion changes what a gate reads. */
            scratch.runnable_conditional.clear();
            scratch.ready_jobs.clear();
            const auto barrier_mark = serakki::undo::mark(session.journal);
            for (auto job_slot = jobs.conditional_head; job_slot != slot::kNoSlot;
                 job_slot = jobs.rows[job_slot].cond_next) {
                const auto &job = jobs.rows[job_slot];
                if (job.id > cutoff) {
                    continue;
                }
                const auto owner_slot = job.owner_slot;
                const auto definition_index = items.definitions[owner_slot];
                const serakki::condition::Context context{
                    session,
                    barrier_mark,
                    barrier_mark,
                    barrier_mark,
                    owner_slot,
                    items.ids[owner_slot],
                    items.locations[owner_slot],
                    {config.items.entries[definition_index].uid, definition_index},
                };
                const auto run_while = recipes[job.recipe_idx].run_while_idx;
                if (serakki::condition::evaluate(run_while, context, outcomes.condition).active) {
                    scratch.runnable_conditional.push_back(job_slot);
                }
            }
            for (const auto job_slot : scratch.runnable_conditional) {
                if (serakki::job::credit(session, job_slot)) {
                    scratch.ready_jobs.push_back({jobs.rows[job_slot].id, job_slot});
                }
            }

            serakki::simulation::advance_job_timeline(session);
            serakki::job::collect(session, cutoff, scratch.ready_jobs);
            if (!std::ranges::is_sorted(scratch.ready_jobs, {}, &serakki::job::handle::JobHandle::id)) {
                std::ranges::sort(scratch.ready_jobs, {}, &serakki::job::handle::JobHandle::id);
            }
            for (const auto handle : scratch.ready_jobs) {
                serakki::job::complete(session, records, random, handle, scratch.job_plan, outcomes, inputs);
            }

            /* An earlier pulse may retire an owner before its turn or its next pulse. */
            serakki::simulation::begin_intervals(session);
            serakki::interval::collect(session, cutoff, scratch.due_owners);
            for (const auto owner : scratch.due_owners) {
                if (!serakki::item::handle::live(items, owner)) {
                    continue;
                }
                serakki::interval::credit(session, owner.slot, scratch.due_intervals);
                if (items.holds[owner.slot] != 0) {
                    continue;
                }
                for (const auto interval_index : scratch.due_intervals) {
                    if (!serakki::item::handle::live(items, owner)) {
                        break;
                    }
                    serakki::interval::pulse(session, records, random, owner.slot, interval_index, outcomes, inputs);
                }
            }

            serakki::simulation::begin_atmospheres(session);
            serakki::atmosphere::advance(session, cutoff);
            serakki::space::navigation::settle(session, previous_space);
            serakki::simulation::finish_step(session);
        }
    }

} // namespace serakki::simulation
