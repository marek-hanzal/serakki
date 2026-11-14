#pragma once

#include "game_runtime/service/runtime_state.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
[[nodiscard]] std::expected<BoardGeometry, OutcomeFailure>
read_geometry(const RuntimeState &state, const IdentityText &space, const GameConfig &config);
[[nodiscard]] bool is_free_cell(const RuntimeState &state, const IdentityText &space,
                                Position position, const IdentityText &except_item_id = {});
} // namespace serakki
