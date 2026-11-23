#pragma once

#include "outcome/outcome_types.hpp"
#include "routing/schema/scratch.hpp"
#include "runtime-undo/schema/mark.hpp"

#include <cstdint>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
class Records;
}

namespace neon {

class OutcomePlanner;
class OutcomeExecutor;
class ConditionEvaluator;
class Config;

/*
 * Applies Move Outcomes using reusable routing storage and shared contact rules.
 */
class MovementService {
  public:
    MovementService(const Config &cfg, ConditionEvaluator &cond, OutcomePlanner &planner)
        : cfg_(cfg), cond_(cond), planner_(planner) {}

    /*
     * Spends one Move evaluation on a live, unheld owner within the caller's
     * allowance. Applies the chosen step and records the relocation or contact.
     */
    OutcomeStatus execute_move(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        const SelectedMove &mv,
        serakki::runtime::undo::Mark pop_mark,
        serakki::random::RandomService &random,
        std::uint16_t &remaining_moves,
        OutcomeExecutor &executor
    );

  private:
    const Config &cfg_;
    ConditionEvaluator &cond_;
    OutcomePlanner &planner_;

    serakki::routing::Scratch routing_scratch_;
};

} // namespace neon
