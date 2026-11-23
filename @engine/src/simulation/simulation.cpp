#include "simulation/simulation.hpp"

#include "runtime-undo/service/savepoint.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter/fn/apply.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "outcome/fn/apply.hpp"
#include "outcome/fn/attempt.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome/schema/scratch.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-item/schema/items.hpp"

#include <algorithm>
#include <functional>
#include <optional>
#include <span>
#include <variant>

namespace serakki::random {
class RandomService;
}

namespace neon {

using serakki::runtime::Runtime;
using serakki::runtime::undo::Savepoint;

using serakki::job::record::JobRecord;

using serakki::identity::Identity;
using serakki::item::handle::ItemHandle;
using serakki::job::handle::JobHandle;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

void Simulation::complete_job(
    Runtime &world, serakki::record::Records &records, RandomService &random, JobHandle handle
) {
    const auto &items = world.items();
    const Slot job_slot = handle.slot;
    const auto &job = world.jobs()[job_slot];
    if (!job.alive || job.id != handle.id) return;
    const Slot owner = job.owner_slot;
    if (items.hold(owner) != 0) return;
    const Identity owner_id = items.id(owner);
    const DefIdx def_idx = items.definition_index(owner);

    const serakki::board::location::Location orig = items.location(owner);
    const Uid def_uid = cfg_.item(def_idx).uid;
    const auto &recipe = cfg_.recipe(job.recipe_idx);
    const std::uint32_t out_prog = recipe.outcome;
    const auto &prog = cfg_.outcome(out_prog);
    if (prog.fast_direct_counters) {
        world.erase_job(job_slot);
        records.append(JobRecord{JobRecord::Kind::completed, orig.space, handle.id, owner_id, def_uid, recipe.uid});
        const auto &choice = cfg_.choices(*prog.choices)[0];
        for (const auto &effect : cfg_.effects(*choice.entries)) {
            const auto &adjustment = std::get<CounterEff>(effect.body);
            serakki::counter::apply(
                world, records, owner, {owner_id, def_uid, *adjustment.counter, *adjustment.delta}
            );
        }
        return;
    }

    const serakki::runtime::undo::Mark pop_mark = world.undo_mark();
    serakki::condition::Context context{world, pop_mark, pop_mark, pop_mark, owner, owner_id, orig, {def_uid, def_idx}};
    const serakki::outcome::plan::Context plan_context{context, orig, 0};

    const auto rmark = records.mark();
    try {
        serakki::outcome::plan::select(
            prog, plan_context, random, outcome_scratch_.condition, outcome_scratch_.selection, job_plan_
        );

        Savepoint sp(world);
        const std::uint32_t prefix = records.reserve();
        world.erase_job(job_slot);
        auto st = serakki::outcome::apply(world, records, job_plan_, random, outcome_scratch_, production_);
        if (!st) {
            records.truncate(rmark);
            return;
        }
        records.fill(
            prefix,
            JobRecord{JobRecord::Kind::completed, orig.space, handle.id, owner_id, def_uid, recipe.uid}
        );
        sp.commit();
    } catch (...) {
        records.truncate(rmark);
        throw;
    }
}

void Simulation::pulse_interval(
    Runtime &world,
    serakki::record::Records &records,
    RandomService &random,
    Slot owner_slot,
    std::uint32_t iv_idx
) {
    const auto &items = world.items();
    const DefIdx def_idx = items.definition_index(owner_slot);
    const auto &iv = cfg_.item(def_idx).intervals[iv_idx];
    const serakki::board::location::Location orig = items.location(owner_slot);
    const Identity owner_id = items.id(owner_slot);
    const Uid def_uid = cfg_.item(def_idx).uid;
    const serakki::runtime::undo::Mark pop_mark = world.undo_mark();
    serakki::condition::Context context{world, pop_mark, pop_mark, pop_mark, owner_slot, owner_id, orig, {def_uid, def_idx}};
    const serakki::outcome::plan::Context plan_context{context, orig, 0};
    (void)serakki::outcome::attempt(world, records, iv.outcome, plan_context, random, outcome_scratch_, production_);
}

void Simulation::advance(Runtime &world, serakki::record::Records &records, RandomService &random, std::uint64_t steps) {
    const auto &jobs = world.jobs();
    const auto &items = world.items();
    for (std::uint64_t step = 0; step < steps; ++step) {
        const Identity prev_space = world.current_space();
        const Identity cutoff = world.begin_step();

        // Phase 2: Freeze conditional job run_while before any completion.
        runnable_cond_.clear();
        ready_jobs_.clear();
        const serakki::runtime::undo::Mark barrier_mark = world.undo_mark();
        for (Slot js = jobs.first_conditional(); js != kNoSlot; js = jobs.next_conditional(js)) {
            const auto &jr = jobs[js];
            if (jr.id > cutoff) continue;
            const Slot owner = jr.owner_slot;
            const DefIdx def_idx = items.definition_index(owner);
            serakki::condition::Context context{
                world, barrier_mark, barrier_mark, barrier_mark, owner, items.id(owner), items.location(owner),
                {cfg_.item(def_idx).uid, def_idx},
            };
            if (serakki::condition::evaluate(
                    cfg_.recipe(jr.recipe_idx).run_while_idx, context, outcome_scratch_.condition
                ).active) {
                runnable_cond_.push_back(js);
            }
        }
        for (Slot js : runnable_cond_) {
            if (world.credit_conditional_job(js)) {
                ready_jobs_.push_back({jobs[js].id, js});
            }
        }

        world.advance_job_timeline();
        world.collect_due_unconditional_jobs(cutoff, ready_jobs_);

        if (!std::ranges::is_sorted(ready_jobs_, {}, &JobHandle::id)) {
            std::ranges::sort(ready_jobs_, {}, &JobHandle::id);
        }
        for (const JobHandle handle : ready_jobs_) {
            complete_job(world, records, random, handle);
        }

        // Phase 3: Advance scheduled items present at step start in ascending item_id order.
        world.begin_intervals();
        world.collect_due_timer_owners(cutoff, due_timer_owners_);
        for (ItemHandle owner : due_timer_owners_) {
            if (!items.live(owner)) continue;
            world.credit_timer_owner(owner.slot, due_intervals_);
            if (items.hold(owner.slot) != 0) continue;
            for (std::uint32_t iv_idx : due_intervals_) {
                if (!items.live(owner)) break;
                pulse_interval(world, records, random, owner.slot, iv_idx);
            }
        }

        // Phase 4 & 5: Advance atmosphere transitions and settle navigation history.
        world.begin_atmospheres();
        world.advance_atmospheres(cutoff);
        world.settle_history(prev_space);
        world.finish_step();
    }
}

} // namespace neon
