#pragma once

#include "identity/schema/identity.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "production-input/schema/index.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <expected>
#include <span>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::record {
class Records;
}

namespace serakki::production::input {
struct Claim;
struct Scratch;
}

namespace neon {
class ConditionEvaluator;
class Config;
struct EvalFrame;

enum class StartBlock : std::uint8_t { held, busy, available, run_while, shortage };

struct StartRefusal {
    StartBlock block = StartBlock::held;
    serakki::identity::Identity owner = 0;
    serakki::uid::Uid recipe = 0;
    serakki::identity::Identity blocking_job = 0;
    serakki::production::input::Index input_index = 0;
};

Failure start_refusal_to_failure(StartRefusal refusal);

class ProductionService {
  public:
    ProductionService(const Config &cfg, ConditionEvaluator &cond, serakki::production::input::Scratch &input_scratch)
        : cfg_(cfg), cond_(cond), input_scratch_(input_scratch) {}

    [[nodiscard]] std::expected<serakki::slot::Slot, StartRefusal> start(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        serakki::slot::Slot owner_slot,
        DefIdx recipe_idx,
        const EvalFrame &gate_frame
    );

    [[nodiscard]] std::expected<void, serakki::identity::Identity>
    cancel(serakki::runtime::Runtime &world, serakki::record::Records &records, serakki::slot::Slot job_slot);

  private:
    void pay(
        serakki::runtime::Runtime &world,
        serakki::record::Records &records,
        serakki::identity::Identity consumer,
        std::span<const serakki::production::input::Claim> claims
    );

    const Config &cfg_;
    ConditionEvaluator &cond_;
    serakki::production::input::Scratch &input_scratch_;
};

} // namespace neon
