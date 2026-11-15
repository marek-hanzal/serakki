#pragma once

#include "item_interaction/schema/item_reference.hpp"

#include <optional>

namespace serakki {
struct ExactDropSource {
    RuntimeId item_id{}, revision{};
    BoardLocation location;
};
struct SemanticOccupant {
    RuntimeId item_id{};
    Symbol item_uid;
};
struct ExactOccupant {
    RuntimeId item_id{}, revision{};
};
template <typename Occupant> struct DropCommandTarget {
    BoardLocation location;
    std::optional<Occupant> occupant;
};
struct SemanticDropCommand {
    RuntimeId item_hold_id{};
    BoardItemReference source;
    DropCommandTarget<SemanticOccupant> target;
};
struct ExactDropCommand {
    RuntimeId item_hold_id{};
    ExactDropSource source;
    DropCommandTarget<ExactOccupant> target;
};
using DropCommand = std::variant<SemanticDropCommand, ExactDropCommand>;
[[nodiscard]] DropCommand read_drop_command(const nlohmann::ordered_json &source,
                                            const GameConfig &config,
                                            const std::shared_ptr<RuntimeMemory> &memory);
} // namespace serakki
