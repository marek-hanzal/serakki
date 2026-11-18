#include "wire/service/read_interaction.hpp"
#include "game_error/error/failure.hpp"
#include "wire/service/wire_input.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <string_view>

namespace serakki {
    namespace {
        [[noreturn]] void malformed(const char *message) {
            throw Failure(FailureCode::message, message);
        }

        void object(WireValue value, std::initializer_list<std::string_view> allowed) {
            if (!value.is_object())
                malformed("Item command must be an object.");
            for (const auto field : value) {
                const auto key = field.key();
                if (std::ranges::find(allowed, key) == allowed.end())
                    malformed("Item command contains an unknown field.");
            }
        }

        WireValue field(WireValue value, std::string_view name) {
            const auto found = value.find(name);
            if (!found)
                malformed("Item command is missing a required field.");
            return *found;
        }

        std::string_view kind(WireValue value) {
            if (!value.is_string())
                malformed("Item command identity must be a string.");
            const auto &text = value.string();
            if (text.empty())
                malformed("Item command identity must not be empty.");
            return text;
        }

        Identity integer(WireValue value, bool positive, const char *error) {
            if (!value.is_number())
                malformed(error);
            const auto scalar = value.number();
            if (!std::isfinite(scalar) || scalar < (positive ? 1.0 : 0.0) ||
                scalar > static_cast<double>(last_identity) || scalar != std::floor(scalar))
                malformed(error);
            return static_cast<Identity>(scalar);
        }

        Identity identity(WireValue value) {
            return integer(value, true, "Item command identity must be a positive safe integer.");
        }

        DefinitionId uid(WireValue value) {
            constexpr auto *error = "Item command UID must be a positive u32 number.";
            const auto scalar = integer(value, true, error);
            if (scalar > UINT32_MAX)
                malformed(error);
            return static_cast<DefinitionId>(scalar);
        }

        BoardLocation location(WireValue value) {
            object(value, {"space", "position"});
            const auto &point = field(value, "position");
            object(point, {"x", "y"});
            return {identity(field(value, "space")),
                    integer(
                        field(point, "x"),
                        false,
                        "Item command coordinate must be a safe nonnegative integer."
                    ),
                    integer(
                        field(point, "y"),
                        false,
                        "Item command coordinate must be a safe nonnegative integer."
                    )};
        }

        WireValue target_occupant(WireValue target) {
            object(target, {"kind", "location", "occupant"});
            if (kind(field(target, "kind")) != "slot")
                malformed("Item drop target kind must be slot.");
            return field(target, "occupant");
        }

        SemanticDropCommand
        semantic_drop(WireValue actor, WireValue target, WireValue occupant, Identity hold) {
            object(actor, {"itemId", "itemUid", "location"});
            SemanticDropCommand command{hold,
                                        {identity(field(actor, "itemId")),
                                         uid(field(actor, "itemUid")),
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
    } // namespace

    SemanticDropCommand read_semantic_drop_command(WireValue actor, WireValue target) {
        return semantic_drop(actor, target, target_occupant(target), 0);
    }

    DropCommand read_drop_command(WireValue source) {
        object(source, {"kind", "itemHoldId", "source", "target"});
        const auto tag = kind(field(source, "kind"));
        const auto target = field(source, "target");
        const auto occupant = target_occupant(target);
        Identity hold = 0;
        if (source.contains("itemHoldId"))
            hold = identity(source.at("itemHoldId"));
        if (tag == "semantic")
            return semantic_drop(field(source, "source"), target, occupant, hold);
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

    ReceiveCommand read_receive_command(WireValue source) {
        constexpr std::array<std::string_view, 4> fields{"sourceItemId",
                                                         "sourceRevision",
                                                         "targetItemId",
                                                         "targetRevision"};
        if (!source.is_object() || source.size() != fields.size())
            malformed("Apply/Receive requires exact references.");
        for (const auto field : source) {
            const auto key = field.key();
            if (std::ranges::find(fields, key) == fields.end())
                malformed("Apply/Receive contains unknown field.");
        }
        constexpr auto *error = "Apply/Receive requires positive safe integer references.";
        return {integer(source.at(fields[0]), true, error),
                integer(source.at(fields[1]), true, error),
                integer(source.at(fields[2]), true, error),
                integer(source.at(fields[3]), true, error)};
    }
} // namespace serakki
