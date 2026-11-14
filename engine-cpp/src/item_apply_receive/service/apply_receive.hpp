#pragma once

#include "game_event/schema/game_event.hpp"
#include "game_persistence/service/write_state.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
class RuntimeDraft;
class RuntimeIdentity;
class MaterialAllocationScratch;
class MovePathScratch;
struct ApplyReceiveCommand {
    IdentityText source_item_id, source_revision, target_item_id, target_revision;
};
struct ApplyReceiveResult {
    ItemInteracted event;
    std::shared_ptr<const CapturedItem> source_before, target_before, source_after, target_after;
};
[[nodiscard]] ApplyReceiveCommand read_apply_receive_command(const nlohmann::ordered_json &source,
                                                             std::shared_ptr<RuntimeMemory> memory);
[[nodiscard]] ApplyReceiveResult
apply_receive(RuntimeDraft &draft, const RuntimeState &facts, const ApplyReceiveCommand &command,
              const GameConfig &config, RuntimeIdentity &identity, ConditionEvaluator &conditions,
              MaterialAllocationScratch &materials, MovePathScratch &moves,
              EngineProfile *profile = nullptr, std::uint64_t tick = 0);
[[nodiscard]] nlohmann::ordered_json write_apply_receive_result(const ApplyReceiveResult &result,
                                                                const GameConfig &config);
} // namespace serakki
