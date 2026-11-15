#pragma once

#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
struct LifecycleReplacement {
    std::shared_ptr<const CapturedItem> source;
    RuntimeId successor_id{};
};
[[nodiscard]] OutcomeStatus remove_self(RuntimeDraft &draft, RuntimeId owner_id,
                                        const GameConfig &config);
[[nodiscard]] std::expected<std::optional<LifecycleReplacement>, OutcomeFailure>
replace_self(RuntimeDraft &draft, RuntimeId owner_id, Symbol item_uid, const GameConfig &config,
             RuntimeIdAllocator &identity);
} // namespace serakki
