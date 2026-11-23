#include "simulation/fn/advance.hpp"

#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "interval/fn/pulse.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "job/fn/complete.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/types.hpp"
#include "outcome/schema/scratch.hpp"
#include "recipe/schema/catalog.hpp"
#include "item-handle/fn/live.hpp"
#include "item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "simulation/schema/scratch.hpp"
#include "recipe/schema/recipe.hpp"
#include "definition/schema/def_ref.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <algorithm>
#include <cstdint>
#include <functional>
#include <optional>
#include <vector>

namespace serakki::simulation {

void advance(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::random::State &random,
    std::uint64_t steps,
    Scratch &scratch,
    serakki::outcome::Scratch &outcomes,
    serakki::production::input::Scratch &inputs
) {
    const auto &config = runtime.config();
    const auto &recipes = config.recipes.entries;
    const auto &jobs = runtime.jobs();
    const auto &items = runtime.items();
    for (std::uint64_t step = 0; step < steps; ++step) {
        const auto previous_space = runtime.current_space();
        const auto cutoff = runtime.begin_step();

        /* Freeze Run while before any Job completion changes what a gate reads. */
        scratch.runnable_conditional.clear();
        scratch.ready_jobs.clear();
        const auto barrier_mark = runtime.undo_mark();
        for (auto job_slot = jobs.conditional_head; job_slot != neon::kNoSlot;
             job_slot = jobs.rows[job_slot].cond_next) {
            const auto &job = jobs.rows[job_slot];
            if (job.id > cutoff) continue;
            const auto owner_slot = job.owner_slot;
            const auto definition_index = items.definitions[owner_slot];
            const serakki::condition::Context context{
                runtime, barrier_mark, barrier_mark, barrier_mark, owner_slot, items.ids[owner_slot],
                items.locations[owner_slot], {config.items.entries[definition_index].uid, definition_index},
            };
            const auto run_while = recipes[job.recipe_idx].run_while_idx;
            if (serakki::condition::evaluate(run_while, context, outcomes.condition).active) {
                scratch.runnable_conditional.push_back(job_slot);
            }
        }
        for (const auto job_slot : scratch.runnable_conditional) {
            if (runtime.credit_conditional_job(job_slot)) {
                scratch.ready_jobs.push_back({jobs.rows[job_slot].id, job_slot});
            }
        }

        runtime.advance_job_timeline();
        runtime.collect_due_unconditional_jobs(cutoff, scratch.ready_jobs);
        if (!std::ranges::is_sorted(scratch.ready_jobs, {}, &serakki::job::handle::JobHandle::id)) {
            std::ranges::sort(scratch.ready_jobs, {}, &serakki::job::handle::JobHandle::id);
        }
        for (const auto handle : scratch.ready_jobs) {
            serakki::job::complete(runtime, records, random, handle, scratch.job_plan, outcomes, inputs);
        }

        /* An earlier pulse may retire an owner before its turn or its next pulse. */
        runtime.begin_intervals();
        runtime.collect_due_timer_owners(cutoff, scratch.due_owners);
        for (const auto owner : scratch.due_owners) {
            if (!serakki::item::handle::live(items, owner)) continue;
            runtime.credit_timer_owner(owner.slot, scratch.due_intervals);
            if (items.holds[owner.slot] != 0) continue;
            for (const auto interval_index : scratch.due_intervals) {
                if (!serakki::item::handle::live(items, owner)) break;
                serakki::interval::pulse(runtime, records, random, owner.slot, interval_index, outcomes, inputs);
            }
        }

        runtime.begin_atmospheres();
        runtime.advance_atmospheres(cutoff);
        runtime.settle_history(previous_space);
        runtime.finish_step();
    }
}

}
