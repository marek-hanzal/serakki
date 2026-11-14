#include "item_interaction/schema/drop_result.hpp"

#include "game_config/schema/game_config.hpp"

#include <type_traits>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
Json location(const BoardLocation &value) {
    return {{"space", value.space.text()},
            {"position", {{"x", value.position.x}, {"y", value.position.y}}}};
}
Json moved(const MovedActor &value) {
    return {{"itemId", value.item_id.text()},
            {"revision", value.revision.text()},
            {"previousLocation", location(value.previous_location)},
            {"location", location(value.location)}};
}
Json interacted(const InteractedActor &value, const GameConfig &config) {
    Json current = nullptr;
    if (value.current) {
        const auto &actor = *value.current;
        current = {{"itemId", actor.item_id.text()},
                   {"itemUid", config.symbols().text(actor.item_uid)},
                   {"revision", actor.revision.text()},
                   {"location", location(actor.location)}};
    }
    return {{"itemId", value.item_id.text()},
            {"previousRevision", value.previous_revision.text()},
            {"previousLocation", location(value.previous_location)},
            {"current", std::move(current)}};
}
std::string_view reason(DropRejectedReason value) {
    switch (value) {
    case DropRejectedReason::occupied:
        return "occupied";
    case DropRejectedReason::blocked:
        return "blocked";
    case DropRejectedReason::stale_source:
        return "stale-source";
    case DropRejectedReason::stale_target:
        return "stale-target";
    case DropRejectedReason::invalid_target:
        return "invalid-target";
    }
    std::unreachable();
}
} // namespace
Json write_drop_result(const DropResult &result, const GameConfig &config) {
    return std::visit(
        [&](const auto &value) -> Json {
            using Result = std::decay_t<decltype(value)>;
            if constexpr (std::is_same_v<Result, DropMoved>) {
                auto output = moved(value.actor);
                output["kind"] = "move";
                return output;
            } else if constexpr (std::is_same_v<Result, DropSwapped>)
                return {{"kind", "swap"},
                        {"source", moved(value.source)},
                        {"target", moved(value.target)}};
            else if constexpr (std::is_same_v<Result, DropInteracted>) {
                auto target = interacted(value.target.actor, config);
                target["itemUid"] = config.symbols().text(value.target.item_uid);
                return {{"kind", "interaction"},
                        {"interactionUid", config.symbols().text(value.interaction_uid)},
                        {"on", value.on == InteractionOn::apply ? "apply" : "receive"},
                        {"source", interacted(value.source, config)},
                        {"target", std::move(target)}};
            } else if constexpr (std::is_same_v<Result, DropIgnored>)
                return {{"kind", "ignored"},
                        {"reason", "same-location"},
                        {"itemId", value.item_id.text()},
                        {"location", location(value.location)}};
            else {
                static_assert(std::is_same_v<Result, DropRejected>);
                Json output{{"kind", "reject"},
                            {"reason", reason(value.reason)},
                            {"itemId", value.item_id.text()}};
                if (value.target_item_id.present())
                    output["targetItemId"] = value.target_item_id.text();
                return output;
            }
        },
        result);
}
} // namespace serakki
