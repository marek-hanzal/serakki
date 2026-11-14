#pragma once

#include "outcome/type/outcome_result.hpp"

namespace serakki {
enum class LineRunFailure : std::uint8_t { disabled, run_while_disabled, input_unavailable };
struct LineRunUnavailable {
    IdentityText owner_item_id;
    Symbol production_uid;
    LineRunFailure reason;
    std::size_t input_index{};
};
using LineStartFailure = std::variant<OutcomeFailure, LineRunUnavailable>;
[[nodiscard]] EngineError line_start_error(LineStartFailure failure, const GameConfig &config,
                                           const std::shared_ptr<RuntimeMemory> &memory);
} // namespace serakki
