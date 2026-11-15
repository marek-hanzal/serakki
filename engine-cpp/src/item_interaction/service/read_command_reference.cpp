#include "item_interaction/service/read_command_reference.hpp"

#include "engine_symbol/service/read_symbol.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "item_interaction/schema/drop_command.hpp"
#include "runtime_id/service/read_runtime_id.hpp"

#include <algorithm>
#include <cmath>
#include <type_traits>

namespace serakki {
namespace {
using Json = nlohmann::ordered_json;
[[noreturn]] void invalid_command(const char *message) {
    throw EngineError(ErrorCode::invalid_message, message);
}
void command_object(const Json &source, std::initializer_list<std::string_view> fields) {
    if (!source.is_object())
        invalid_command("Item command must be an object.");
    for (const auto &[key, ignored] : source.items()) {
        static_cast<void>(ignored);
        if (std::ranges::find(fields, key) == fields.end())
            invalid_command("Item command contains an unknown field.");
    }
}
const Json &field(const Json &source, std::string_view name) {
    const auto value = source.find(name);
    if (value == source.end())
        invalid_command("Item command is missing a required field.");
    return *value;
}
std::string_view string(const Json &source) {
    if (!source.is_string())
        invalid_command("Item command identity must be a string.");
    const auto &value = source.get_ref<const std::string &>();
    if (value.empty())
        invalid_command("Item command identity must not be empty.");
    return value;
}
std::uint64_t coordinate(const Json &source) {
    if (!source.is_number())
        invalid_command("Item command coordinate must be a safe nonnegative integer.");
    const auto value = source.get<double>();
    if (!std::isfinite(value) || value < 0 || value > 9'007'199'254'740'991.0 ||
        std::floor(value) != value)
        invalid_command("Item command coordinate must be a safe nonnegative integer.");
    return static_cast<std::uint64_t>(value);
}
RuntimeId id(const Json &source, const std::shared_ptr<RuntimeMemory> &) {
    try {
        return read_runtime_id(source);
    } catch (const std::invalid_argument &) {
        invalid_command("Item command identity must be a positive safe integer.");
    }
}
Symbol uid(const Json &source, const GameConfig &) {
    try {
        return read_author_uid(source);
    } catch (const std::invalid_argument &) {
        invalid_command("Item command UID must be a positive u32 number.");
    }
}
BoardLocation location(const Json &source, const std::shared_ptr<RuntimeMemory> &memory) {
    command_object(source, {"space", "position"});
    const auto &position = field(source, "position");
    command_object(position, {"x", "y"});
    return {id(field(source, "space"), memory),
            {coordinate(field(position, "x")), coordinate(field(position, "y"))}};
}
BoardItemReference board_reference(const Json &source, const GameConfig &config,
                                   const std::shared_ptr<RuntimeMemory> &memory) {
    command_object(source, {"itemId", "itemUid", "location"});
    return {id(field(source, "itemId"), memory), uid(field(source, "itemUid"), config),
            location(field(source, "location"), memory)};
}
} // namespace

ItemCommandReference read_item_reference(const nlohmann::ordered_json &source,
                                         const GameConfig &config,
                                         const std::shared_ptr<RuntimeMemory> &memory) {
    if (source.contains("revision")) {
        command_object(source, {"itemId", "revision"});
        return ExactItemReference{id(field(source, "itemId"), memory),
                                  id(field(source, "revision"), memory)};
    }
    return board_reference(source, config, memory);
}
DropCommand read_drop_command(const nlohmann::ordered_json &source, const GameConfig &config,
                              const std::shared_ptr<RuntimeMemory> &memory) {
    command_object(source, {"kind", "itemHoldId", "source", "target"});
    const auto kind = string(field(source, "kind"));
    const auto &target = field(source, "target");
    command_object(target, {"kind", "location", "occupant"});
    if (string(field(target, "kind")) != "slot")
        invalid_command("Item drop target kind must be slot.");
    const auto &occupant = field(target, "occupant");
    RuntimeId hold{};
    if (const auto found = source.find("itemHoldId"); found != source.end())
        hold = id(*found, memory);
    if (kind == "semantic") {
        auto reference = board_reference(field(source, "source"), config, memory);
        DropCommandTarget<SemanticOccupant> slot{location(field(target, "location"), memory), {}};
        if (!occupant.is_null()) {
            command_object(occupant, {"itemId", "itemUid"});
            slot.occupant = SemanticOccupant{id(field(occupant, "itemId"), memory),
                                             uid(field(occupant, "itemUid"), config)};
        }
        return SemanticDropCommand{hold, reference, slot};
    }
    if (kind == "exact") {
        const auto &value = field(source, "source");
        command_object(value, {"itemId", "revision", "location"});
        ExactDropSource reference{id(field(value, "itemId"), memory),
                                  id(field(value, "revision"), memory),
                                  location(field(value, "location"), memory)};
        DropCommandTarget<ExactOccupant> slot{location(field(target, "location"), memory), {}};
        if (!occupant.is_null()) {
            command_object(occupant, {"itemId", "revision"});
            slot.occupant = ExactOccupant{id(field(occupant, "itemId"), memory),
                                          id(field(occupant, "revision"), memory)};
        }
        return ExactDropCommand{hold, reference, slot};
    }
    invalid_command("Item drop command kind is invalid.");
}

const RuntimeItem &read_command_reference(const RuntimeState &state,
                                          const ItemCommandReference &reference) {
    return std::visit(
        [&](const auto &value) -> const RuntimeItem & {
            using Reference = std::decay_t<decltype(value)>;
            const auto handle = state.find_item(value.item_id);
            if constexpr (std::is_same_v<Reference, BoardItemReference>) {
                if (handle) {
                    const auto &item = state.item(*handle);
                    if (item.item_uid == value.item_uid && item.location() == value.location)
                        return item;
                }
                throw EngineError::domain(
                    DomainTag::board_item_reference_conflict, {{"itemId", value.item_id}},
                    "The Item no longer has the selected identity and location.");
            } else {
                static_assert(std::is_same_v<Reference, ExactItemReference>);
                if (!handle)
                    throw EngineError::missing_item(value.item_id, "The command Item is missing.");
                const auto &item = state.item(*handle);
                if (item.revision != value.revision)
                    throw EngineError::domain(DomainTag::revision_conflict, {{"entityId", item.id}},
                                              "The Item reference is stale.");
                return item;
            }
        },
        reference);
}
} // namespace serakki
