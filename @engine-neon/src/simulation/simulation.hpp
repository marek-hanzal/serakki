#pragma once

#include "condition/condition.hpp"
#include "config/config.hpp"
#include "kernel/random.hpp"
#include "outcome/executor.hpp"
#include "outcome/planner.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"

#include <cstdint>
#include <vector>

namespace neon {

class Simulation {
  public:
    Simulation(
        const Config &cfg,
        ConditionEvaluator &cond,
        OutcomePlanner &planner,
        OutcomeExecutor &executor
    )
        : cfg_(cfg), cond_(cond), planner_(planner), executor_(executor) {}

    void advance(World &world, ReceiptArena &receipts, Random &random, std::uint64_t steps);

  private:
    struct ReadyJob {
        Identity id = 0;
        Slot slot = kNoSlot;
    };

    struct TimerTurn {
        Identity id = 0;
        ItemHandle handle{};
    };

    void complete_job(World &world, ReceiptArena &receipts, Random &random, ReadyJob rj);
    void pulse_interval(World &world, ReceiptArena &receipts, Random &random, Slot owner_slot, std::uint32_t iv_idx);

    const Config &cfg_;
    ConditionEvaluator &cond_;
    OutcomePlanner &planner_;
    OutcomeExecutor &executor_;

    std::vector<Slot> runnable_cond_;
    std::vector<Slot> due_uncond_;
    std::vector<ReadyJob> ready_jobs_;
    std::vector<Slot> due_owner_slots_;
    std::vector<TimerTurn> timer_turns_;
    std::vector<std::uint32_t> due_intervals_;
    SelectedPlan job_plan_;
};

} // namespace neon
