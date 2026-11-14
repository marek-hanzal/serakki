#pragma once

#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
struct LifecycleReplacement {
    std::shared_ptr<const CapturedItem> source;
    IdentityText successor_id;
};
[[nodiscard]] OutcomeStatus remove_self(RuntimeDraft &draft, const IdentityText &owner_id,
                                        const GameConfig &config);
[[nodiscard]] std::expected<std::optional<LifecycleReplacement>, OutcomeFailure>
replace_self(RuntimeDraft &draft, const IdentityText &owner_id, Symbol item_uid,
             const GameConfig &config, RuntimeIdentity &identity);
} // namespace serakki
