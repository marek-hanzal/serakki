#include "simulation/simulation.hpp"

#include "condition/condition.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/failure.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "outcome/executor.hpp"
#include "outcome/planner.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"

#include <algorithm>
#include <stdexcept>
#include <cstddef>
#include <functional>
#include <optional>
#include <span>
#include <utility>
#include <variant>

namespace serakki::random {
class RandomService;
}

namespace neon {

using serakki::identity::Identity;
using serakki::job::handle::JobHandle;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

void Simulation::complete_job(World &world, ReceiptArena &receipts, RandomService &random, JobHandle handle) {
    const Slot live = world.find_job(handle.id);
    if (live == kNoSlot || live != handle.slot) return;
    const auto jr = world.job(live);
    if (world.job_remaining_ms(live) != 0)
        throw std::logic_error("Completion cohort contains non-ready Job.");
    const Slot owner = world.find_item(jr.owner_id);
    if (owner == kNoSlot) throw std::logic_error("Paid Job lost its owner.");
    if (world.item_hold(owner) != 0) return;
    const DefIdx def_idx = world.item_def(owner);
    const DefIdx rec_idx = cfg_.find_recipe(def_idx, jr.recipe_uid);
    if (rec_idx == kNoDef) throw std::logic_error("Paid Job lost its recipe.");

    const serakki::board::location::Location orig = world.item_loc(owner);
    const Uid def_uid = cfg_.item(def_idx).uid;
    const std::uint32_t out_prog = cfg_.recipe(rec_idx).outcome;
    const auto &prog = cfg_.outcome(out_prog);
    if (prog.fast_direct_counters) {
        world.erase_job(live);
        receipts.append(
            WorkReceipt{WorkEventKind::completed, orig.space, jr.id, jr.owner_id, def_uid, jr.recipe_uid}
        );
        const auto &cb = cfg_.choices(*prog.choices)[0];
        for (const auto &ef : cfg_.effects(*cb.entries)) {
            const auto &ce = std::get<CounterEff>(ef.body);
            if (const auto res = world.apply_counter_delta(owner, ce.counter->idx, *ce.delta)) {
                if (res->first != res->second) {
                    receipts.append(
                        CounterReceiptEv{jr.owner_id, def_uid, ce.counter->uid, res->first, res->second}
                    );
                }
            }
        }
        return;
    }

    const std::size_t pop_mark = world.undo_mark();
    EvalFrame ef{world, pop_mark, pop_mark, pop_mark, owner, jr.owner_id, orig, {def_uid, def_idx}};
    OutcomeFrame of{ef, orig, 0};

    const auto rmark = receipts.mark();
    try {
        planner_.prepare_admitted(out_prog, of, random, job_plan_);

        World::Savepoint sp(world);
        const std::uint32_t prefix = receipts.reserve();
        world.erase_job(live);
        auto st = executor_.apply(world, receipts, job_plan_, random);
        if (!st) {
            receipts.truncate(rmark);
            return;
        }
        receipts.fill(
            prefix,
            WorkReceipt{WorkEventKind::completed, orig.space, jr.id, jr.owner_id, def_uid, jr.recipe_uid}
        );
        sp.commit();
    } catch (...) {
        receipts.truncate(rmark);
        throw;
    }
}

void Simulation::pulse_interval(
    World &world,
    ReceiptArena &receipts,
    RandomService &random,
    Slot owner_slot,
    std::uint32_t iv_idx
) {
    const DefIdx def_idx = world.item_def(owner_slot);
    const auto &iv = (*cfg_.item(def_idx).intervals)[iv_idx];
    const serakki::board::location::Location orig = world.item_loc(owner_slot);
    const Identity owner_id = world.item_id(owner_slot);
    const Uid def_uid = cfg_.item(def_idx).uid;
    const std::size_t pop_mark = world.undo_mark();
    EvalFrame ef{world, pop_mark, pop_mark, pop_mark, owner_slot, owner_id, orig, {def_uid, def_idx}};
    OutcomeFrame of{ef, orig, 0};
    (void)executor_.attempt(world, receipts, iv.outcome, of, random);
}

void Simulation::advance(World &world, ReceiptArena &receipts, RandomService &random, std::uint64_t steps) {
    for (std::uint64_t step = 0; step < steps; ++step) {
        const Identity prev_space = world.current_space();
        const Identity cutoff = world.begin_step();

        // Phase 2: Freeze conditional job run_while before any completion.
        runnable_cond_.clear();
        ready_jobs_.clear();
        const std::size_t barrier_mark = world.undo_mark();
        for (Slot js = world.first_cond_job(); js != kNoSlot; js = world.job(js).cond_next) {
            const auto &jr = world.job(js);
            if (jr.id > cutoff) continue;
            const Slot owner = world.find_item(jr.owner_id);
            if (owner == kNoSlot) throw std::logic_error("Conditional Job lost its owner.");
            const DefIdx def_idx = world.item_def(owner);
            const DefIdx rec_idx = cfg_.find_recipe(def_idx, jr.recipe_uid);
            if (rec_idx == kNoDef) throw std::logic_error("Conditional Job lost its recipe.");
            EvalFrame ef{
                world, barrier_mark, barrier_mark, barrier_mark, owner, jr.owner_id, world.item_loc(owner),
                {cfg_.item(def_idx).uid, def_idx},
            };
            if (cond_.evaluate(cfg_.recipe(rec_idx).run_while, ef, false).active) {
                runnable_cond_.push_back(js);
            }
        }
        for (Slot js : runnable_cond_) {
            world.credit_conditional_job(js);
            if (world.job_remaining_ms(js) == 0) {
                ready_jobs_.push_back({world.job(js).id, js});
            }
        }

        world.advance_job_timeline();
        due_uncond_.clear();
        world.collect_due_unconditional_jobs(cutoff, due_uncond_);
        for (Slot js : due_uncond_) ready_jobs_.push_back({world.job(js).id, js});

        if (ready_jobs_.size() > 1) {
            std::ranges::sort(ready_jobs_, {}, &JobHandle::id);
        }
        for (const JobHandle handle : ready_jobs_) {
            complete_job(world, receipts, random, handle);
        }

        // Phase 3: Advance scheduled items present at step start in ascending item_id order.
        world.begin_intervals();
        world.collect_due_timer_owners(cutoff, due_owner_slots_);
        timer_turns_.clear();
        timer_turns_.reserve(due_owner_slots_.size());
        for (Slot s : due_owner_slots_) {
            timer_turns_.push_back({world.item_id(s), world.handle_of(s)});
        }
        for (const TimerTurn &turn : timer_turns_) {
            if (turn.id > cutoff || !world.live(turn.handle)) continue;
            world.credit_timer_owner(turn.handle.slot, due_intervals_);
            if (world.item_hold(turn.handle.slot) != 0) continue;
            for (std::uint32_t iv_idx : due_intervals_) {
                if (!world.live(turn.handle)) break;
                pulse_interval(world, receipts, random, turn.handle.slot, iv_idx);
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
