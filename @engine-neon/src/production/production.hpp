#pragma once

#include "condition/condition.hpp"
#include "config/config.hpp"
#include "error/failure.hpp"
#include "production/material_allocator.hpp"
#include "world/receipts.hpp"
#include "world/world.hpp"

#include <cstdint>
#include <expected>

namespace neon {

enum class StartBlock : std::uint8_t { held, busy, available, run_while, shortage };

struct StartRefusal {
    StartBlock block = StartBlock::held;
    Identity owner = 0;
    DefUid recipe = 0;
    Identity blocking_job = 0;
    std::size_t input_index = 0;
};

Failure start_refusal_to_failure(StartRefusal refusal);

class ProductionService {
  public:
    ProductionService(const Config &cfg, ConditionEvaluator &cond, MaterialAllocator &alloc)
        : cfg_(cfg), cond_(cond), alloc_(alloc) {}

    [[nodiscard]] std::expected<Slot, StartRefusal> start(
        World &world,
        ReceiptArena &receipts,
        Slot owner_slot,
        DefIdx recipe_idx,
        const EvalFrame &gate_frame
    );

    [[nodiscard]] std::expected<void, Identity>
    cancel(World &world, ReceiptArena &receipts, Slot job_slot);

  private:
    void pay(World &world, ReceiptArena &receipts, Identity consumer);

    const Config &cfg_;
    ConditionEvaluator &cond_;
    MaterialAllocator &alloc_;
};

} // namespace neon
