#pragma once

#include "item_location/schema/board_location.hpp"

#include <nlohmann/json.hpp>

namespace serakki {
class JsonOutput;
void append_location(JsonOutput &output, const IdentityText &space, Position position);
void append_location(JsonOutput &output, const BoardLocation &location);
[[nodiscard]] nlohmann::ordered_json write_location(const BoardLocation &location);
} // namespace serakki
