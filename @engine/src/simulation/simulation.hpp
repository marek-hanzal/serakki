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

namespace serakki::outcome {
struct Scratch;
}

namespace neon {
class Config;
class ProductionService;

class Simulation {
  public:
    Simulation(
        const Config &cfg,
        serakki::outcome::Scratch &outcome_scratch,
        ProductionService &production
    )
        : cfg_(cfg), outcome_scratch_(outcome_scratch), production_(production) {}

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
    serakki::outcome::Scratch &outcome_scratch_;
    ProductionService &production_;

    serakki::slot::SlotVector runnable_cond_;
    serakki::job::handle::JobHandleVector ready_jobs_;
    std::vector<serakki::item::handle::ItemHandle> due_timer_owners_;
    std::vector<DefIdx> due_intervals_;
    serakki::outcome::plan::Plan job_plan_;
};

} // namespace neon
