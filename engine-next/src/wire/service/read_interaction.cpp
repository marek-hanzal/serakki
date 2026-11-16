#include "wire/service/read_interaction.hpp"
#include "game_error/error/failure.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <string_view>

namespace serakki::next {
namespace {
using Json = nlohmann::ordered_json;
[[noreturn]] void malformed(const char *message) { throw Failure(FailureCode::message, message); }
void object(const Json &value, std::initializer_list<std::string_view> allowed) {
    if (!value.is_object())
        malformed("Item command must be an object.");
    for (const auto &[key, ignored] : value.items()) {
        static_cast<void>(ignored);
        if (std::ranges::find(allowed, key) == allowed.end())
            malformed("Item command contains an unknown field.");
    }
}
const Json &field(const Json &value, std::string_view name) {
    const auto found = value.find(name);
    if (found == value.end())
        malformed("Item command is missing a required field.");
    return *found;
}
std::string_view kind(const Json &value) {
    if (!value.is_string())
        malformed("Item command identity must be a string.");
    const auto &text = value.get_ref<const std::string &>();
    if (text.empty())
        malformed("Item command identity must not be empty.");
    return text;
}
Identity integer(const Json &value, bool positive, const char *error) {
    if (!value.is_number())
        malformed(error);
    const auto scalar = value.get<double>();
    if (!std::isfinite(scalar) || scalar < (positive ? 1.0 : 0.0) ||
        scalar > static_cast<double>(last_identity) || scalar != std::floor(scalar))
        malformed(error);
    return static_cast<Identity>(scalar);
}
Identity identity(const Json &value) {
    return integer(value, true, "Item command identity must be a positive safe integer.");
}
DefinitionId uid(const Json &value) {
    constexpr auto *error = "Item command UID must be a positive u32 number.";
    const auto scalar = integer(value, true, error);
    if (scalar > UINT32_MAX)
        malformed(error);
    return static_cast<DefinitionId>(scalar);
}
BoardLocation location(const Json &value) {
    object(value, {"space", "position"});
    const auto &point = field(value, "position");
    object(point, {"x", "y"});
    return {identity(field(value, "space")),
            integer(field(point, "x"), false,
                    "Item command coordinate must be a safe nonnegative integer."),
            integer(field(point, "y"), false,
                    "Item command coordinate must be a safe nonnegative integer.")};
}
} // namespace
DropCommand read_drop_command(const Json &source) {
    object(source, {"kind", "itemHoldId", "source", "target"});
    const auto tag = kind(field(source, "kind"));
    const auto &target = field(source, "target");
    object(target, {"kind", "location", "occupant"});
    if (kind(field(target, "kind")) != "slot")
        malformed("Item drop target kind must be slot.");
    const auto &occupant = field(target, "occupant");
    Identity hold = 0;
    if (source.contains("itemHoldId"))
        hold = identity(source.at("itemHoldId"));
    if (tag == "semantic") {
        const auto &actor = field(source, "source");
        object(actor, {"itemId", "itemUid", "location"});
        SemanticDropCommand command{hold,
                                    {identity(field(actor, "itemId")), uid(field(actor, "itemUid")),
                                     location(field(actor, "location"))},
                                    location(field(target, "location")),
                                    {}};
        if (!occupant.is_null()) {
            object(occupant, {"itemId", "itemUid"});
            command.occupant = SemanticDropOccupant{identity(field(occupant, "itemId")),
                                                    uid(field(occupant, "itemUid"))};
        }
        return command;
    }
    if (tag == "exact") {
        const auto &actor = field(source, "source");
        object(actor, {"itemId", "revision", "location"});
        ExactDropCommand command{hold,
                                 {identity(field(actor, "itemId")),
                                  identity(field(actor, "revision")),
                                  location(field(actor, "location"))},
                                 location(field(target, "location")),
                                 {}};
        if (!occupant.is_null()) {
            object(occupant, {"itemId", "revision"});
            command.occupant = ExactDropOccupant{identity(field(occupant, "itemId")),
                                                 identity(field(occupant, "revision"))};
        }
        return command;
    }
    malformed("Item drop command kind is invalid.");
}
ReceiveCommand read_receive_command(const Json &source) {
    constexpr std::array<std::string_view, 4> fields{"sourceItemId", "sourceRevision",
                                                     "targetItemId", "targetRevision"};
    if (!source.is_object() || source.size() != fields.size())
        malformed("Apply/Receive requires exact references.");
    for (const auto &[key, ignored] : source.items()) {
        static_cast<void>(ignored);
        if (std::ranges::find(fields, key) == fields.end())
            malformed("Apply/Receive contains unknown field.");
    }
    constexpr auto *error = "Apply/Receive requires positive safe integer references.";
    return {integer(source.at(fields[0]), true, error), integer(source.at(fields[1]), true, error),
            integer(source.at(fields[2]), true, error), integer(source.at(fields[3]), true, error)};
}
} // namespace serakki::next
