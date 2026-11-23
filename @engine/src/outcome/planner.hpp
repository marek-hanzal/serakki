#pragma once

#include <cstdint>
#include <vector>

namespace serakki::random {
class RandomService;
}

namespace serakki::condition {
struct Scratch;
}

namespace neon {
class Config;
struct ChoiceBranch;
struct OutcomeFrame;
struct SelectedPlan;

class OutcomePlanner {
  public:
    OutcomePlanner(const Config &cfg, serakki::condition::Scratch &condition_scratch)
        : cfg_(cfg), condition_scratch_(condition_scratch) {}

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
    serakki::condition::Scratch &condition_scratch_;
    std::vector<const ChoiceBranch *> eligible_;
};

} // namespace neon
