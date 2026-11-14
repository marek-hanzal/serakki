#pragma once

#include "space/service/reset_space.hpp"

namespace serakki {
// Material cleanup requires an idle root. It retires only the first exact ID
// occurrence and silently discards work owned by interior identities.
[[nodiscard]] std::expected<std::pmr::vector<EngineFact>, OutcomeFailure>
remove_item(RuntimeDraft &draft, const IdentityText &item_id, const GameConfig &config);
} // namespace serakki
