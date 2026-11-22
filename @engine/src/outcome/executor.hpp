#pragma once

#include "identity/schema/identity.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "outcome/outcome_types.hpp"

#include <cstdint>
#include <vector>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::placement {
struct Scratch;
}

namespace serakki::record {
class Records;
}

namespace neon {
class Config;
class MovementService;
class OutcomePlanner;
class ProductionService;

class OutcomeExecutor {
  public:
    OutcomeExecutor(
        const Config &cfg,
        OutcomePlanner &planner,
        ProductionService &production,
        MovementService &movement,
        serakki::placement::Scratch &placement_scratch
    )
        : cfg_(cfg), planner_(planner), prod_(production), move_(movement), placement_scratch_(placement_scratch) {}

    OutcomeStatus attempt(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        std::uint32_t program_idx,
        const OutcomeFrame &frame,
        serakki::random::RandomService &random
    );

    OutcomeStatus apply(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const SelectedPlan &plan,
        serakki::random::RandomService &random
    );

    OutcomeStatus apply_with_allowance(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const SelectedPlan &plan,
        serakki::random::RandomService &random,
        std::uint16_t &remaining_moves
    );

  private:
    struct ReplaceRecord {
        serakki::identity::Identity source_id = 0;
        serakki::identity::Identity successor_id = 0;
        std::vector<serakki::counter::runtime::CounterRuntime> source_counters;
    };

    const Config &cfg_;
    OutcomePlanner &planner_;
    ProductionService &prod_;
    MovementService &move_;
    /*
     * The Session scratch also used by item.spawn. Plans are consumed within
     * a single Outcome.
     */
    serakki::placement::Scratch &placement_scratch_;
    SelectedPlan attempt_plan_;
};

} // namespace neon
