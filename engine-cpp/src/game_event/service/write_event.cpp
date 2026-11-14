#include "game_event/service/write_event.hpp"

#include "counter/service/write_counter.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_json/service/json_output.hpp"
#include "game_persistence/service/write_state.hpp"
#include "item_location/service/write_location.hpp"

#include <type_traits>

namespace serakki {
namespace {
void text_field(JsonOutput &output, std::string_view prefix, std::string_view text) {
    output.raw(prefix);
    output.string(text);
}
void location_field(JsonOutput &output, std::string_view prefix, const BoardLocation &location) {
    output.raw(prefix);
    append_location(output, location);
}
} // namespace

void append_game_event(JsonOutput &output, const GameEvent &event, const GameConfig &config) {
    const auto text = [&](Symbol uid) { return config.symbols().text(uid); };
    std::visit(
        [&](const auto &value) {
            using Event = std::decay_t<decltype(value)>;
            output.raw("{\"type\":");
            if constexpr (std::is_same_v<Event, JobStarted> ||
                          std::is_same_v<Event, JobCompleted> ||
                          std::is_same_v<Event, JobAborted>) {
                output.string(std::is_same_v<Event, JobStarted>     ? "job:started"
                              : std::is_same_v<Event, JobCompleted> ? "job:completed"
                                                                    : "job:aborted");
                const auto &job = value.job;
                text_field(output, ",\"space\":", job.space.text());
                text_field(output, ",\"jobId\":", job.job_id.text());
                text_field(output, ",\"ownerItemId\":", job.owner_item_id.text());
                text_field(output, ",\"itemUid\":", text(job.item_uid));
                text_field(output, ",\"productionUid\":", text(job.production_uid));
                if constexpr (std::is_same_v<Event, JobAborted>)
                    text_field(output, ",\"reason\":",
                               value.reason == JobAbortReason::owner_removed ? "owner-removed"
                                                                             : "player-cancelled");
            } else if constexpr (std::is_same_v<Event, SpaceReset>) {
                output.string("space:reset");
                text_field(output, ",\"space\":", value.space.text());
                text_field(output, ",\"spaceUid\":", text(value.space_uid));
            } else if constexpr (std::is_same_v<Event, ItemMoved> ||
                                 std::is_same_v<Event, ItemPlaced>) {
                output.string(std::is_same_v<Event, ItemMoved> ? "item:moved" : "item:placed");
                text_field(output, ",\"itemId\":", value.item_id.text());
                text_field(output, ",\"itemUid\":", text(value.item_uid));
                location_field(output, ",\"previousLocation\":", value.previous_location);
                location_field(output, ",\"location\":", value.location);
                if constexpr (std::is_same_v<Event, ItemPlaced>)
                    text_field(output, ",\"originItemId\":", value.origin_item_id.text());
            } else if constexpr (std::is_same_v<Event, ItemSwapped>) {
                output.string("item:swapped");
                text_field(output, ",\"sourceItemId\":", value.source_item_id.text());
                text_field(output, ",\"sourceItemUid\":", text(value.source_item_uid));
                text_field(output, ",\"targetItemId\":", value.target_item_id.text());
                text_field(output, ",\"targetItemUid\":", text(value.target_item_uid));
                location_field(output, ",\"sourceLocation\":", value.source_location);
                location_field(output, ",\"targetLocation\":", value.target_location);
            } else if constexpr (std::is_same_v<Event, ItemInteracted>) {
                output.string("item:interacted");
                text_field(output, ",\"space\":", value.space.text());
                text_field(output, ",\"sourceItemId\":", value.source_item_id.text());
                text_field(output, ",\"sourceItemUid\":", text(value.source_item_uid));
                text_field(output, ",\"targetItemId\":", value.target_item_id.text());
                text_field(output, ",\"targetItemUid\":", text(value.target_item_uid));
                text_field(output, ",\"interactionUid\":", text(value.interaction_uid));
                text_field(output,
                           ",\"on\":", value.on == InteractionOn::apply ? "apply" : "receive");
                if (value.via)
                    text_field(output, ",\"via\":", "move");
                if (value.target_location.space.present())
                    location_field(output, ",\"targetLocation\":", value.target_location);
            } else if constexpr (std::is_same_v<Event, ItemDisappeared>) {
                output.string("item:disappeared");
                text_field(output, ",\"space\":", value.space.text());
                text_field(output, ",\"itemId\":", value.item_id.text());
                text_field(output, ",\"itemUid\":", text(value.item_uid));
                location_field(output, ",\"location\":", value.location);
            } else if constexpr (std::is_same_v<Event, CounterChanged>) {
                output.string("counter:changed");
                text_field(output, ",\"itemId\":", value.item_id.text());
                text_field(output, ",\"itemUid\":", text(value.item_uid));
                text_field(output, ",\"counterUid\":", text(value.counter_uid));
                output.raw(",\"previous\":");
                append_counter(output, value.previous);
                output.raw(",\"state\":");
                append_counter(output, value.state);
            } else if constexpr (std::is_same_v<Event, ItemRemoved>) {
                output.string("item:removed");
                output.raw(",\"snapshot\":");
                append_terminal_item(output, *value.snapshot, config);
            } else if constexpr (std::is_same_v<Event, ItemSpawned>) {
                output.string("item:spawned");
                text_field(output, ",\"itemId\":", value.item_id.text());
                text_field(output, ",\"itemUid\":", text(value.item_uid));
                text_field(output, ",\"originItemId\":", value.origin_item_id.text());
                location_field(output, ",\"location\":", value.location);
            } else if constexpr (std::is_same_v<Event, ItemConsumed>) {
                output.string("item:consumed");
                text_field(output, ",\"space\":", value.space.text());
                text_field(output, ",\"sourceItemId\":", value.source_item_id.text());
                text_field(output, ",\"ownerItemId\":", value.owner_item_id.text());
                text_field(output, ",\"itemUid\":", text(value.item_uid));
                location_field(output, ",\"sourceLocation\":", value.source_location);
            } else if constexpr (std::is_same_v<Event, CurrentSpaceChanged>) {
                output.string("current-space:changed");
                text_field(output, ",\"previousSpace\":", value.previous_space.text());
                text_field(output, ",\"currentSpace\":", value.current_space.text());
                if (value.destroyed_space_uid.present())
                    text_field(output, ",\"destroyedSpaceUid\":", text(value.destroyed_space_uid));
            } else {
                static_assert(std::is_same_v<Event, void>,
                              "Every GameEvent needs its wire projection");
            }
            output.character('}');
        },
        event);
}
nlohmann::ordered_json write_game_event(const GameEvent &event, const GameConfig &config) {
    JsonOutput output;
    append_game_event(output, event, config);
    return output.captured_dom_from_wire();
}
} // namespace serakki
