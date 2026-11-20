#pragma once

#include "condition/condition.hpp"
#include "config/config.hpp"
#include "kernel/random.hpp"
#include "outcome/outcome_types.hpp"

#include <cstdint>
#include <vector>

namespace neon {

class OutcomePlanner {
  public:
    OutcomePlanner(const Config &cfg, ConditionEvaluator &cond) : cfg_(cfg), cond_(cond) {}

    void prepare(std::uint32_t program_idx, const OutcomeFrame &frame, Random &random, SelectedPlan &out);
    void prepare_admitted(std::uint32_t program_idx, const OutcomeFrame &frame, Random &random, SelectedPlan &out);

  private:
    const Config &cfg_;
    ConditionEvaluator &cond_;
    std::vector<const ChoiceBranch *> eligible_;
};

} // namespace neon
