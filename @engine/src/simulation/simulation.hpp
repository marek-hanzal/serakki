#pragma once

#include "item-handle/schema/item_handle.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "kernel/types.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <cstdint>
#include <vector>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::job::handle {
struct JobHandle;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
class Records;
}

namespace serakki::condition {
struct Scratch;
}

namespace serakki::outcome::plan {
struct Scratch;
}

namespace neon {
class Config;
class OutcomeExecutor;

class Simulation {
  public:
    Simulation(
        const Config &cfg,
        serakki::condition::Scratch &condition_scratch,
        serakki::outcome::plan::Scratch &plan_scratch,
        OutcomeExecutor &executor
    )
        : cfg_(cfg), condition_scratch_(condition_scratch), plan_scratch_(plan_scratch), executor_(executor) {}

    void advance(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        serakki::random::RandomService &random,
        std::uint64_t steps
    );

  private:
    void complete_job(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        serakki::random::RandomService &random,
        serakki::job::handle::JobHandle handle
    );
    void pulse_interval(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        serakki::random::RandomService &random,
        serakki::slot::Slot owner_slot,
        std::uint32_t iv_idx
    );

    const Config &cfg_;
    serakki::condition::Scratch &condition_scratch_;
    serakki::outcome::plan::Scratch &plan_scratch_;
    OutcomeExecutor &executor_;

    serakki::slot::SlotVector runnable_cond_;
    serakki::job::handle::JobHandleVector ready_jobs_;
    std::vector<serakki::item::handle::ItemHandle> due_timer_owners_;
    std::vector<DefIdx> due_intervals_;
    serakki::outcome::plan::Plan job_plan_;
};

} // namespace neon
