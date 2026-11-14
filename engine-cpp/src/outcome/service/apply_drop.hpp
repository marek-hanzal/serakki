#pragma once

#include "game_random/service/seeded_random.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"
#include "outcome/type/prepared_table.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
[[nodiscard]] OutcomeStatus apply_item_drop(RuntimeDraft &draft, const ResolvedItemDrop &drop,
                                            const BoardLocation &origin,
                                            const IdentityText &origin_item_id,
                                            const GameConfig &config, RuntimeIdentity &identity,
                                            SeededRandom &random);
[[nodiscard]] OutcomeStatus apply_self_drop(RuntimeDraft &draft, const ResolvedSelfDrop &drop,
                                            const BoardLocation &origin, const GameConfig &config,
                                            RuntimeIdentity &identity, SeededRandom &random);
[[nodiscard]] RuntimeItem relocate_exact(RuntimeDraft &draft, const IdentityText &item_id,
                                         const BoardLocation &location, const GameConfig &config,
                                         RuntimeIdentity &identity);
} // namespace serakki
