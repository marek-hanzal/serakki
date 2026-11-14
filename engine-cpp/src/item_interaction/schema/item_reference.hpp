#pragma once

#include "game_runtime/service/runtime_state.hpp"

#include <nlohmann/json.hpp>
#include <variant>

namespace serakki {
class GameConfig;
struct BoardItemReference {
    IdentityText item_id;
    Symbol item_uid;
    BoardLocation location;
};
struct ExactItemReference {
    IdentityText item_id, revision;
};
using ItemCommandReference = std::variant<BoardItemReference, ExactItemReference>;
[[nodiscard]] ItemCommandReference
read_item_reference(const nlohmann::ordered_json &source, const GameConfig &config,
                    const std::shared_ptr<RuntimeMemory> &memory);
} // namespace serakki
