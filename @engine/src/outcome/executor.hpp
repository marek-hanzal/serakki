#pragma once

#include "identity/schema/identity.hpp"
#include "outcome/outcome_types.hpp"
#include "world/world_types.hpp"

#include <cstdint>
#include <vector>

namespace serakki::random {
class RandomService;
}

namespace neon {
class Config;
class MovementService;
class OutcomePlanner;
class PlacementPlanner;
class ProductionService;
class CommandRecords;
class World;

class OutcomeExecutor {
  public:
    OutcomeExecutor(
        const Config &cfg,
        OutcomePlanner &planner,
        ProductionService &production,
        MovementService &movement,
        PlacementPlanner &placement
    )
        : cfg_(cfg), planner_(planner), prod_(production), move_(movement), place_(placement) {}

    OutcomeStatus attempt(
        World &world,
        CommandRecords &records,
        std::uint32_t program_idx,
        const OutcomeFrame &frame,
        serakki::random::RandomService &random
    );

    OutcomeStatus apply(
        World &world,
        CommandRecords &records,
        const SelectedPlan &plan,
        serakki::random::RandomService &random
    );

    OutcomeStatus apply_with_allowance(
        World &world,
        CommandRecords &records,
        const SelectedPlan &plan,
        serakki::random::RandomService &random,
        std::uint16_t &remaining_moves
    );

  private:
    struct ReplaceRecord {
        serakki::identity::Identity source_id = 0;
        serakki::identity::Identity successor_id = 0;
        std::vector<ItemCounterEntry> source_counters;
    };

    const Config &cfg_;
    OutcomePlanner &planner_;
    ProductionService &prod_;
    MovementService &move_;
    PlacementPlanner &place_;
    SelectedPlan attempt_plan_;
};

} // namespace neon
