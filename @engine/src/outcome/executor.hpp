#pragma once

#include "identity/schema/identity.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/outcome_types.hpp"
#include "routing/schema/scratch.hpp"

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

namespace serakki::condition {
struct Scratch;
}

namespace serakki::outcome::plan {
struct Context;
struct Scratch;
}

namespace neon {
class Config;
class ProductionService;

class OutcomeExecutor {
  public:
    OutcomeExecutor(
        const Config &cfg,
        serakki::condition::Scratch &condition_scratch,
        serakki::outcome::plan::Scratch &plan_scratch,
        ProductionService &production,
        serakki::placement::Scratch &placement_scratch
    )
        : cfg_(cfg), condition_scratch_(condition_scratch), plan_scratch_(plan_scratch), prod_(production),
          placement_scratch_(placement_scratch) {}

    OutcomeStatus attempt(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        std::uint32_t program_idx,
        const serakki::outcome::plan::Context &context,
        serakki::random::RandomService &random
    );

    OutcomeStatus apply(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const serakki::outcome::plan::Plan &plan,
        serakki::random::RandomService &random
    );

    OutcomeStatus apply_with_allowance(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const serakki::outcome::plan::Plan &plan,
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
    serakki::condition::Scratch &condition_scratch_;
    serakki::outcome::plan::Scratch &plan_scratch_;
    ProductionService &prod_;
    /*
     * The Session scratch also used by item.spawn. Plans are consumed within
     * a single Outcome.
     */
    serakki::placement::Scratch &placement_scratch_;
    serakki::routing::Scratch routing_scratch_;
    serakki::outcome::plan::Plan attempt_plan_;
};

} // namespace neon
