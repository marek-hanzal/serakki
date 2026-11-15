#pragma once
#include "runtime_id/schema/runtime_id.hpp"
#include <nlohmann/json.hpp>
#include <string_view>
namespace serakki {
// JSON Number value policy accepts 1.0/1e0; zero is explicit caller admission.
[[nodiscard]] RuntimeId read_runtime_id(const nlohmann::ordered_json &value, bool zero = false);
[[nodiscard]] RuntimeId read_runtime_key(std::string_view key);
} // namespace serakki
