#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"
#include "production/schema/production.hpp"
#include "production_input/fn/allocate_materials.hpp"

namespace serakki {
struct InputPlan {
    IdentityText owner_item_id;
    Symbol production_uid;
    std::size_t input_index{};
    StorageRange items;
};
struct InputPlans {
    explicit InputPlans(std::pmr::memory_resource *memory) : plans(memory), item_ids(memory) {}
    std::pmr::vector<InputPlan> plans;
    std::pmr::vector<IdentityText> item_ids;
    std::optional<std::size_t> unavailable;
    std::uint64_t candidate_visits{};
};
// Allocator keys represent external identity uniqueness, including duplicate
// intermediate occurrences; returned plans own IDs before scratch is reused.
[[nodiscard]] InputPlans resolve_inputs(const RuntimeState &state, const RuntimeItem &owner,
                                        const ProductionLine &line, const GameConfig &config,
                                        MaterialAllocationScratch &scratch,
                                        const std::shared_ptr<RuntimeMemory> &memory);
[[nodiscard]] OutcomeStatus apply_inputs(RuntimeDraft &draft, const InputPlans &plans,
                                         const GameConfig &config);
} // namespace serakki
