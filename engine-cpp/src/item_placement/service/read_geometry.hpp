#pragma once

#include "game_runtime/service/runtime_state.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
[[nodiscard]] std::expected<BoardGeometry, OutcomeFailure>
read_geometry(const RuntimeState &state, RuntimeId space, const GameConfig &config);
[[nodiscard]] bool is_free_cell(const RuntimeState &state, RuntimeId space, Position position,
                                RuntimeId except_item_id = {});
} // namespace serakki
