#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
[[nodiscard]] std::expected<std::pmr::vector<EngineFact>, OutcomeFailure>
reset_space(RuntimeDraft &draft, const IdentityText &space, Symbol space_uid,
            const IdentityText &creating_owner_id, const GameConfig &config,
            RuntimeIdentity &identity);
} // namespace serakki
