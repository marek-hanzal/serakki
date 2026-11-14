#pragma once

#include "space/service/reset_space.hpp"

namespace serakki {
struct ResolvedSpace {
    explicit ResolvedSpace(std::pmr::memory_resource *memory) : facts(memory) {}
    IdentityText space;
    std::pmr::vector<EngineFact> facts;
};
// A retired owner has no destination and causes no initialization. Existing rooms
// return their canonical identity handle; callers own navigation and fact order.
[[nodiscard]] std::expected<std::optional<ResolvedSpace>, OutcomeFailure>
resolve_space_instance(RuntimeDraft &draft, Symbol space_uid, const IdentityText &owner_id,
                       const GameConfig &config, RuntimeIdentity &identity);
} // namespace serakki
