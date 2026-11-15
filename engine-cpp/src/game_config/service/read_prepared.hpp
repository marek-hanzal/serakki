#pragma once

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"

#include <expected>

namespace serakki {

// Compilation defers authored grammar failures until this exact operand is read
// by its owning operation; skipped alternatives never pass through this boundary.
template <typename T>
[[nodiscard]] const T &read_prepared(const std::expected<T, ProgramDiagnostic> &value,
                                     const GameConfig &) {
    if (!value) {
        throw EngineError(ErrorCode::invalid_runtime, value.error().message);
    }
    return *value;
}

} // namespace serakki
