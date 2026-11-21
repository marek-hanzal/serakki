#pragma once

#include "identity/schema/identity.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "outcome/outcome_types.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <vector>

namespace neon {
class ConditionEvaluator;
class Config;
class OutcomeExecutor;
class OutcomePlanner;
class Random;
class ReceiptArena;
class World;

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
    struct TimerTurn {
        serakki::identity::Identity id = 0;
        serakki::item::handle::ItemHandle handle{};
    };

    void complete_job(World &world, ReceiptArena &receipts, Random &random, serakki::job::handle::JobHandle handle);
    void pulse_interval(
        World &world, ReceiptArena &receipts, Random &random, serakki::slot::Slot owner_slot, std::uint32_t iv_idx
    );

    const Config &cfg_;
    ConditionEvaluator &cond_;
    OutcomePlanner &planner_;
    OutcomeExecutor &executor_;

    std::vector<serakki::slot::Slot> runnable_cond_;
    std::vector<serakki::slot::Slot> due_uncond_;
    std::vector<serakki::job::handle::JobHandle> ready_jobs_;
    std::vector<serakki::slot::Slot> due_owner_slots_;
    std::vector<TimerTurn> timer_turns_;
    std::vector<std::uint32_t> due_intervals_;
    SelectedPlan job_plan_;
};

} // namespace neon
