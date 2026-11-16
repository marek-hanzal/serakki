#pragma once

#include "movement/schema/interaction.hpp"
#include <nlohmann/json.hpp>

namespace serakki::next {
[[nodiscard]] DropCommand read_drop_command(const nlohmann::ordered_json &source);
[[nodiscard]] ReceiveCommand read_receive_command(const nlohmann::ordered_json &source);
} // namespace serakki::next
