#include "game_event/service/write_event.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_persistence/service/write_state.hpp"

namespace serakki {
namespace {
nlohmann::ordered_json location(const BoardLocation &value) {
    return {{"space", value.space.text()},
            {"position", {{"x", value.position.x}, {"y", value.position.y}}}};
}
nlohmann::ordered_json counter(const CounterState &value) {
    nlohmann::ordered_json result = {{"value", value.value.number()}};
    if (value.min)
        result["min"] = value.min->number();
    if (value.max)
        result["max"] = value.max->number();
    return result;
}
} // namespace

nlohmann::ordered_json write_game_event(const GameEvent &event, const GameConfig &config) {
    const auto text = [&](Symbol uid) { return config.symbols().text(uid); };
    return std::visit(
        [&](const auto &value) -> nlohmann::ordered_json {
            using Event = std::decay_t<decltype(value)>;
            if constexpr (std::is_same_v<Event, JobStarted> ||
                          std::is_same_v<Event, JobCompleted> ||
                          std::is_same_v<Event, JobAborted>) {
                const auto &job = value.job;
                nlohmann::ordered_json result = {
                    {"type", std::is_same_v<Event, JobStarted>     ? "job:started"
                             : std::is_same_v<Event, JobCompleted> ? "job:completed"
                                                                   : "job:aborted"},
                    {"space", job.space.text()},
                    {"jobId", job.job_id.text()},
                    {"ownerItemId", job.owner_item_id.text()},
                    {"itemUid", text(job.item_uid)},
                    {"productionUid", text(job.production_uid)}};
                if constexpr (std::is_same_v<Event, JobAborted>) {
                    result["reason"] = value.reason == JobAbortReason::owner_removed
                                           ? "owner-removed"
                                           : "player-cancelled";
                }
                return result;
            } else if constexpr (std::is_same_v<Event, SpaceReset>) {
                return {{"type", "space:reset"},
                        {"space", value.space.text()},
                        {"spaceUid", text(value.space_uid)}};
            } else if constexpr (std::is_same_v<Event, ItemMoved> ||
                                 std::is_same_v<Event, ItemPlaced>) {
                nlohmann::ordered_json result = {
                    {"type", std::is_same_v<Event, ItemMoved> ? "item:moved" : "item:placed"},
                    {"itemId", value.item_id.text()},
                    {"itemUid", text(value.item_uid)},
                    {"previousLocation", location(value.previous_location)},
                    {"location", location(value.location)}};
                if constexpr (std::is_same_v<Event, ItemPlaced>)
                    result["originItemId"] = value.origin_item_id.text();
                return result;
            } else if constexpr (std::is_same_v<Event, ItemSwapped>) {
                return {{"type", "item:swapped"},
                        {"sourceItemId", value.source_item_id.text()},
                        {"sourceItemUid", text(value.source_item_uid)},
                        {"targetItemId", value.target_item_id.text()},
                        {"targetItemUid", text(value.target_item_uid)},
                        {"sourceLocation", location(value.source_location)},
                        {"targetLocation", location(value.target_location)}};
            } else if constexpr (std::is_same_v<Event, ItemInteracted>) {
                nlohmann::ordered_json result = {
                    {"type", "item:interacted"},
                    {"space", value.space.text()},
                    {"sourceItemId", value.source_item_id.text()},
                    {"sourceItemUid", text(value.source_item_uid)},
                    {"targetItemId", value.target_item_id.text()},
                    {"targetItemUid", text(value.target_item_uid)},
                    {"interactionUid", text(value.interaction_uid)},
                    {"on", value.on == InteractionOn::apply ? "apply" : "receive"}};
                if (value.via)
                    result["via"] = "move";
                if (value.target_location.space.present())
                    result["targetLocation"] = location(value.target_location);
                return result;
            } else if constexpr (std::is_same_v<Event, ItemDisappeared>) {
                return {{"type", "item:disappeared"},
                        {"space", value.space.text()},
                        {"itemId", value.item_id.text()},
                        {"itemUid", text(value.item_uid)},
                        {"location", location(value.location)}};
            } else if constexpr (std::is_same_v<Event, CounterChanged>) {
                return {
                    {"type", "counter:changed"},           {"itemId", value.item_id.text()},
                    {"itemUid", text(value.item_uid)},     {"counterUid", text(value.counter_uid)},
                    {"previous", counter(value.previous)}, {"state", counter(value.state)}};
            } else if constexpr (std::is_same_v<Event, ItemRemoved>) {
                return {{"type", "item:removed"},
                        {"snapshot", write_terminal_item(*value.snapshot, config)}};
            } else if constexpr (std::is_same_v<Event, ItemSpawned>) {
                return {{"type", "item:spawned"},
                        {"itemId", value.item_id.text()},
                        {"itemUid", text(value.item_uid)},
                        {"originItemId", value.origin_item_id.text()},
                        {"location", location(value.location)}};
            } else if constexpr (std::is_same_v<Event, ItemConsumed>) {
                return {{"type", "item:consumed"},
                        {"space", value.space.text()},
                        {"sourceItemId", value.source_item_id.text()},
                        {"ownerItemId", value.owner_item_id.text()},
                        {"itemUid", text(value.item_uid)},
                        {"sourceLocation", location(value.source_location)}};
            } else if constexpr (std::is_same_v<Event, CurrentSpaceChanged>) {
                nlohmann::ordered_json result = {{"type", "current-space:changed"},
                                                 {"previousSpace", value.previous_space.text()},
                                                 {"currentSpace", value.current_space.text()}};
                if (value.destroyed_space_uid.present())
                    result["destroyedSpaceUid"] = text(value.destroyed_space_uid);
                return result;
            }
        },
        event);
}
} // namespace serakki
