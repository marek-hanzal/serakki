#include "simulation/service/simulation.hpp"

#include "condition/service/conditions.hpp"
#include "game_random/service/random.hpp"
#include "outcome/service/outcome_executor.hpp"
#include "outcome/service/outcome_planner.hpp"
#include "receipt/service/receipt_arena.hpp"

#include <algorithm>
#include <optional>
#include <stdexcept>

namespace serakki {
    namespace {
        OutcomeFrame frame(const WorldRead &read, ItemHandle owner) {
            const auto definition = read.item_definition_slot(owner);
            const auto origin = read.location(owner);
            return {{read,
                     SelfReceipt{read, owner},
                     read.item_id(owner),
                     origin,
                     read,
                     {read.catalog().item_at(definition).uid, definition}},
                    origin,
                    0};
        }
    } // namespace

    void Simulation::complete(World &world, ReceiptArena &receipts, Random &random,
                              JobHandle handle) {
        const auto live = world.read().find_job(handle.id);
        if (!live || *live != handle)
            return;
        const auto job = world.read().job(handle);
        if (job.remaining_ms)
            throw std::logic_error("A completion cohort contains work that is not ready.");
        const auto owner = world.read().find_item(job.owner);
        if (!owner)
            throw std::logic_error("A paid Job lost its exact completion owner.");
        if (world.read().hold(*owner))
            return;
        const auto definition_slot = world.read().item_definition_slot(*owner);
        const auto *recipe = catalog_.recipe(definition_slot, job.recipe);
        if (!recipe)
            throw std::logic_error("A paid Job lost its captured recipe.");
        const auto origin = world.read().location(*owner);
        const auto definition = catalog_.item_at(definition_slot).uid;
        const auto mark = receipts.mark();
        try {
            std::optional<ReadFence> observation;
            observation.emplace(world.memory());
            const auto facts = frame(world.read(*observation), *owner);
            // Preparation reads the original Job population. Erasure changes no
            // selection fact, ID or RNG; application must see that owner idle.
            auto plan = planner_.prepare_admitted(recipe->outcome, facts, random);
            if (!plan.needs_observation()) {
                observation.reset();
                const auto prefix = receipts.reserve();
                if (!world.erase_job(handle))
                    throw std::logic_error("Prepared completion lost its exact Job.");
                const auto applied = executor_.apply(world, receipts, plan, random);
                if (!applied)
                    throw std::logic_error("A read-free completion retained an expected refusal.");
                receipts.fill<WorkRecord>(prefix,
                                          WorkRecord{WorkEvent::completed,
                                                     origin.space,
                                                     job.id,
                                                     job.owner,
                                                     definition,
                                                     job.recipe});
                return;
            }
            UndoScope attempt(world.memory());
            const auto prefix = receipts.reserve();
            if (!world.erase_job(handle))
                throw std::logic_error("Prepared completion lost its exact Job.");
            const auto applied = executor_.apply(world, receipts, plan, random);
            if (!applied) {
                receipts.truncate(mark);
                return;
            }
            receipts.fill<WorkRecord>(prefix,
                                      WorkRecord{WorkEvent::completed,
                                                 origin.space,
                                                 job.id,
                                                 job.owner,
                                                 definition,
                                                 job.recipe});
            attempt.commit();
        } catch (...) {
            receipts.truncate(mark);
            throw;
        }
    }

    void Simulation::pulse(World &world, ReceiptArena &receipts, Random &random, ItemHandle owner,
                           CatalogSlot interval) {
        const auto definition = world.read().item_definition_slot(owner);
        const auto &timers = catalog_.item_at(definition).intervals.value();
        const auto program = timers.at(interval).outcome;
        std::optional<ReadFence> observation;
        if (!catalog_.outcome(program).direct_counters)
            observation.emplace(world.memory());
        const auto facts = frame(observation ? world.read(*observation) : world.read(), owner);
        const auto attempted = executor_.attempt(world, receipts, program, facts, random);
        // The clock already consumed this pulse. A refused attempt waits for its
        // next period; the executor owns rollback of that attempt's World/fact suffix.
        if (!attempted)
            return;
    }

    void Simulation::advance(World &world, ReceiptArena &receipts, Random &random,
                             std::uint64_t steps) {
        if (&world.catalog() != &catalog_)
            throw std::logic_error("Simulation belongs to another immutable Catalog.");
        runnable_.clear();
        due_jobs_.clear();
        ready_jobs_.clear();
        timer_owners_.clear();
        due_intervals_.clear();
        for (std::uint64_t step = 0; step < steps; ++step) {
            const auto previous_space = world.read().current_space();
            const auto cutoff = world.begin_step();
            runnable_.clear();
            ready_jobs_.clear();
            {
                ReadFence barrier(world.memory());
                const auto read = world.read(barrier);
                for (auto job = read.first_conditional_job(); job.slot != no_slot;
                     job = read.next_conditional_job(job)) {
                    if (job.id > cutoff)
                        break;
                    const auto value = read.job(job);
                    const auto owner = read.find_item(value.owner);
                    if (!owner)
                        throw std::logic_error("A conditional Job lost its barrier owner.");
                    const auto *recipe =
                        catalog_.recipe(read.item_definition_slot(*owner), value.recipe);
                    if (!recipe)
                        throw std::logic_error("A conditional Job lost its barrier recipe.");
                    if (conditions_.evaluate(recipe->run_while, frame(read, *owner).reads).active)
                        runnable_.push_back(job);
                }
            }
            for (const auto job : runnable_) {
                static_cast<void>(world.credit_job(job, true));
                if (!world.read().job(job).remaining_ms)
                    ready_jobs_.push_back(job);
            }
            world.finish_job_credit();
            world.collect_due_jobs(due_jobs_);
            ready_jobs_.insert(ready_jobs_.end(), due_jobs_.begin(), due_jobs_.end());
            std::ranges::sort(ready_jobs_, {}, &JobHandle::id);
            for (const auto job : ready_jobs_)
                complete(world, receipts, random, job);

            world.begin_intervals();
            world.collect_timer_owners(timer_owners_);
            std::ranges::sort(timer_owners_, {}, &TimerTurn::id);
            for (const auto [id, owner] : timer_owners_) {
                // Earlier pulses can retire a pending owner and reuse its physical
                // slot. Only the captured identity and generation own this turn.
                const auto current = world.read().find_item(id);
                if (!current || *current != owner || id > cutoff)
                    continue;
                world.credit_timer_owner(owner, due_intervals_);
                if (world.read().hold(owner))
                    continue;
                for (const auto interval : due_intervals_) {
                    const auto surviving = world.read().find_item(id);
                    if (!surviving || *surviving != owner)
                        break;
                    pulse(world, receipts, random, owner, interval);
                }
            }
            world.begin_atmospheres();
            world.advance_atmospheres(cutoff);
            world.settle_history(previous_space);
            world.finish_step();
        }
    }
} // namespace serakki
