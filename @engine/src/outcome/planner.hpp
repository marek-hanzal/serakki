#pragma once

#include <cstdint>
#include <vector>

namespace serakki::random {
class RandomService;
}

namespace neon {
class ConditionEvaluator;
class Config;
struct ChoiceBranch;
struct OutcomeFrame;
struct SelectedPlan;

class OutcomePlanner {
  public:
    OutcomePlanner(const Config &cfg, ConditionEvaluator &cond) : cfg_(cfg), cond_(cond) {}

    void prepare(
        std::uint32_t program_idx,
        const OutcomeFrame &frame,
        serakki::random::RandomService &random,
        SelectedPlan &out
    );
    void prepare_admitted(
        std::uint32_t program_idx,
        const OutcomeFrame &frame,
        serakki::random::RandomService &random,
        SelectedPlan &out
    );

  private:
    const Config &cfg_;
    ConditionEvaluator &cond_;
    std::vector<const ChoiceBranch *> eligible_;
};

} // namespace neon
