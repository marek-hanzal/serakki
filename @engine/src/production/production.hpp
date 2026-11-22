#pragma once

#include "identity/schema/identity.hpp"
#include "error/failure.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <expected>
#include <cstddef>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::record {
class Records;
}

namespace neon {
class ConditionEvaluator;
class Config;
class MaterialAllocator;
struct EvalFrame;

enum class StartBlock : std::uint8_t { held, busy, available, run_while, shortage };

struct StartRefusal {
    StartBlock block = StartBlock::held;
    serakki::identity::Identity owner = 0;
    serakki::uid::Uid recipe = 0;
    serakki::identity::Identity blocking_job = 0;
    std::size_t input_index = 0;
};

Failure start_refusal_to_failure(StartRefusal refusal);

class ProductionService {
  public:
    ProductionService(const Config &cfg, ConditionEvaluator &cond, MaterialAllocator &alloc)
        : cfg_(cfg), cond_(cond), alloc_(alloc) {}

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
    void pay(serakki::runtime::Runtime &world, serakki::record::Records &records, serakki::identity::Identity consumer);

    const Config &cfg_;
    ConditionEvaluator &cond_;
    MaterialAllocator &alloc_;
};

} // namespace neon
