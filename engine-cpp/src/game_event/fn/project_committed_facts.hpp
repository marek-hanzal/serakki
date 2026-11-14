#pragma once

#include "game_event/schema/game_event.hpp"
#include "game_runtime/service/runtime_state.hpp"

#include <span>

namespace serakki {
class EngineProfile;

// Calculation receipts retain their order; only publication eligibility reads the
// predecessor and admitted final world. Transient identities stay unpublished.
[[nodiscard]] PagedArray<GameEvent> project_committed_facts(
    const RuntimeState &before, const RuntimeState &after, std::span<const EngineFact> facts,
    const std::shared_ptr<RuntimeMemory> &memory, EngineProfile *profile = nullptr);

} // namespace serakki
