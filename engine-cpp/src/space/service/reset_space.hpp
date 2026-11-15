#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
[[nodiscard]] std::expected<std::pmr::vector<EngineFact>, OutcomeFailure>
reset_space(RuntimeDraft &draft, RuntimeId space, Symbol space_uid, RuntimeId creating_owner_id,
            const GameConfig &config, RuntimeIdAllocator &identity);
} // namespace serakki
