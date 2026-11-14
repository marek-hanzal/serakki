#pragma once

#include "item_apply_receive/schema/interaction.hpp"
#include "item_location/schema/board_location.hpp"

#include <nlohmann/json.hpp>
#include <optional>
#include <variant>

namespace serakki {
class GameConfig;
enum class DropRejectedReason : std::uint8_t {
    occupied,
    blocked,
    stale_source,
    stale_target,
    invalid_target
};
struct MovedActor {
    IdentityText item_id, revision;
    BoardLocation previous_location, location;
};
struct CurrentActor {
    IdentityText item_id;
    Symbol item_uid;
    IdentityText revision;
    BoardLocation location;
};
struct InteractedActor {
    IdentityText item_id, previous_revision;
    BoardLocation previous_location;
    std::optional<CurrentActor> current;
};
struct InteractedTarget {
    InteractedActor actor;
    Symbol item_uid;
};
struct DropMoved {
    MovedActor actor;
};
struct DropSwapped {
    MovedActor source, target;
};
struct DropInteracted {
    Symbol interaction_uid;
    InteractionOn on;
    InteractedActor source;
    InteractedTarget target;
};
struct DropIgnored {
    IdentityText item_id;
    BoardLocation location;
};
struct DropRejected {
    DropRejectedReason reason;
    IdentityText item_id, target_item_id;
};
using DropResult = std::variant<DropMoved, DropSwapped, DropInteracted, DropIgnored, DropRejected>;
[[nodiscard]] nlohmann::ordered_json write_drop_result(const DropResult &result,
                                                       const GameConfig &config);
} // namespace serakki
