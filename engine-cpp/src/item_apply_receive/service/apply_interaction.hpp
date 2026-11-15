#pragma once

#include "item_apply_receive/service/read_interaction.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
class SeededRandom;
class RuntimeDraft;
class RuntimeIdAllocator;
class MaterialAllocationScratch;
class MovePathScratch;

struct InteractionApply {
    const RuntimeState &condition_snapshot;
    const RuntimeState &subject_state;
    const RuntimeItem &source;
    const RuntimeItem &target;
    const SelectedInteraction &selected;
};
[[nodiscard]] OutcomeStatus
apply_interaction(RuntimeDraft &draft, const InteractionApply &props, const GameConfig &config,
                  RuntimeIdAllocator &identity, ConditionEvaluator &conditions,
                  MaterialAllocationScratch &materials, MovePathScratch &moves,
                  SeededRandom &random, EngineProfile *profile = nullptr, std::uint64_t tick = 0);
} // namespace serakki
