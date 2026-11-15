#pragma once

#include "engine_symbol/schema/symbol.hpp"

#include <nlohmann/json.hpp>
#include <string_view>

namespace serakki {
[[nodiscard]] Symbol read_author_uid(const nlohmann::ordered_json &value);
// Numeric JSON record keys alone use this canonical decimal spelling boundary.
[[nodiscard]] Symbol read_author_key(std::string_view key);
} // namespace serakki
