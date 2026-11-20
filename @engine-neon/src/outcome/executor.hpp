#pragma once

#include "config/config.hpp"
#include "kernel/random.hpp"
#include "movement/movement.hpp"
#include "outcome/outcome_types.hpp"
#include "outcome/planner.hpp"
#include "production/production.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace neon {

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
        ReceiptArena &receipts,
        std::uint32_t program_idx,
        const OutcomeFrame &frame,
        Random &random
    );

    OutcomeStatus apply(
        World &world,
        ReceiptArena &receipts,
        const SelectedPlan &plan,
        Random &random
    );

    OutcomeStatus apply_with_allowance(
        World &world,
        ReceiptArena &receipts,
        const SelectedPlan &plan,
        Random &random,
        std::uint16_t &remaining_moves
    );

  private:
    struct ReplaceReceipt {
        Identity source_id = 0;
        Identity successor_id = 0;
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
