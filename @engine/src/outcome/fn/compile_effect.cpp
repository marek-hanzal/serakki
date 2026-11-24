/* long-file: 301 lines; binds every authored Outcome effect and its operands to the same compiled Config. */
#include "outcome/fn/compile_effect.hpp"

#include "atmosphere/fn/find.hpp"
#include "clock/constant/day_ms.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "config/schema/config.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/value.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "item/fn/find.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "outcome/fn/available.hpp"
#include "outcome/schema/destination.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/operation.hpp"
#include "outcome/schema/quantity.hpp"
#include "outcome/schema/source.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "placement/schema/kind.hpp"
#include "playlist/schema/catalog.hpp"
#include "query/fn/read.hpp"
#include "recipe/fn/find.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "selector/fn/read.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "skb3-value/schema/value.hpp"
#include "space-destination/schema/kind.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <unordered_set>
#include <vector>

namespace serakki::counter {
    struct Catalog;
}

namespace serakki::outcome {

    namespace value = skb3::value;

    using definition::kNoIndex;
    using skb3::value::Value;
    using DestinationKind = space::destination::Kind;
    using PlacementKind = serakki::placement::Kind;

    namespace {

        [[noreturn]] void invalid(const char *message) {
            throw error::make(error::WireErrorCode::invalid_message, message);
        }

        definition::Reference item_definition(Value authored, const item::Catalog &items) {
            const auto uid = uid::read(authored);
            const auto index = item::find(items, uid);
            if (index == kNoIndex) {
                invalid("Outcome Item definition is missing.");
            }
            return {uid, index};
        }

        definition::Reference space_definition(uid::Uid uid, const space::Catalog &spaces) {
            const auto index = space::find(spaces, uid);
            if (index == kNoIndex) {
                invalid("Outcome Space definition is missing.");
            }
            return {uid, index};
        }

        definition::Reference counter_definition(Value authored, const counter::Catalog &counters) {
            const auto uid = uid::read(value::at(authored, "counterUid"));
            const auto index = serakki::counter::find(counters, uid);
            if (index == kNoIndex) {
                invalid("Outcome Counter definition is missing.");
            }
            return {uid, index};
        }

        Destination destination(Value authored, const space::Catalog &spaces, bool for_placement) {
            if (value::is_string(authored) && value::text(authored) == "previous") {
                return {DestinationKind::previous};
            }

            const auto kind = value::text(value::at(authored, "type"));
            if (for_placement && kind == "parent") {
                return {DestinationKind::parent};
            }
            if (kind == "space") {
                return {DestinationKind::global,
                        Destination::Owner::self,
                        space_definition(uid::read(value::at(authored, "spaceUid")), spaces)};
            }
            if (kind != "inventory") {
                invalid("Invalid Outcome destination type.");
            }

            auto owner = Destination::Owner::self;
            if (for_placement) {
                const auto authored_owner = value::text(value::at(authored, "owner"));
                if (authored_owner == "interaction-target") {
                    owner = Destination::Owner::interaction_target;
                } else if (authored_owner != "self") {
                    invalid("Invalid Outcome Inventory owner.");
                }
            }
            return {DestinationKind::inventory,
                    owner,
                    space_definition(uid::read(value::at(authored, "spaceUid")), spaces)};
        }

        Quantity quantity(Value authored) {
            const auto minimum = value::unsigned_integer(value::at(authored, "min"));
            const auto maximum = value::unsigned_integer(value::at(authored, "max"));
            if (minimum == 0 || maximum < minimum) {
                invalid("Invalid Outcome quantity range.");
            }
            return {minimum, maximum};
        }

        Placement placement(Value authored, Source source, const config::Config &config) {
            const auto subject = value::text(value::at(authored, "subject"));
            if (subject != "self" && subject != "item") {
                invalid("Invalid Item Outcome subject.");
            }
            Placement result{.is_self = subject == "self"};
            if (const auto strategy = value::find(authored, "placement")) {
                const auto name = value::text(*strategy);
                if (name == "random") {
                    result.placement = PlacementKind::random;
                } else if (name != "drop") {
                    invalid("Invalid Item Outcome placement strategy.");
                }
            }
            if (const auto target = value::find(authored, "target")) {
                if (result.is_self || result.placement != PlacementKind::drop ||
                    value::text(value::at(*target, "type")) != "position") {
                    invalid("Only Item Drop can specify a positioned target.");
                }
                const auto space = space_definition(uid::read(value::at(*target, "spaceUid")), config.spaces);
                const auto x = value::unsigned_integer(value::at(*target, "x"));
                const auto y = value::unsigned_integer(value::at(*target, "y"));
                const auto &layout = config.spaces.entries[space.index];
                if (x >= layout.width || y >= layout.height) {
                    invalid("Outcome target is outside its initial Space dimensions.");
                }
                result.target = SpawnTarget{space, x, y};
            }
            if (const auto dest = value::find(authored, "destination")) {
                if (result.target) {
                    invalid("Item Outcome cannot specify both destination and target.");
                }
                result.destination = destination(*dest, config.spaces, true);
                if (result.destination->kind == DestinationKind::inventory) {
                    const bool owns_destination = result.destination->owner == Destination::Owner::self;
                    const bool contact = source == Source::dragged || source == Source::receiver;
                    if (!owns_destination && !contact) {
                        invalid("Interaction target requires a contact Outcome.");
                    }
                    if (result.is_self && (owns_destination || source == Source::receiver)) {
                        invalid("Self cannot move into its own Inventory.");
                    }
                }
            }
            if (result.is_self) {
                if (value::find(authored, "itemUid") || value::find(authored, "quantity")) {
                    invalid("Self placement has no authored Item or quantity.");
                }
            } else {
                result.item = item_definition(value::at(authored, "itemUid"), config.items);
                result.quantity = quantity(value::at(authored, "quantity"));
            }
            return result;
        }

        Order order(Value authored, bool contact, definition::Index owner_item, const config::Config &config) {
            const auto index = recipe::find(config.recipes, uid::read(value::at(authored, "productionUid")));
            if (index == kNoIndex) {
                invalid("Order Recipe definition is missing.");
            }
            const auto recipe_owner = config.recipes.entries[index].owner_item;
            const auto target = value::at(authored, "target");
            const auto type = value::text(value::at(target, "type"));
            if (type == "self") {
                /* A contact branch's Self is resolved from its actual participant. */
                if (!contact && recipe_owner != owner_item) {
                    invalid("Order Recipe must belong to Self's Item.");
                }
                return {.recipe_idx = index};
            }
            if (type != "query") {
                invalid("Invalid Order target type.");
            }
            if (uid::read(value::at(target, "itemUid")) != config.items.entries[recipe_owner].uid) {
                invalid("Order Recipe must belong to the queried Item.");
            }
            return {index, query::read_reach(value::at(target, "distance"), false)};
        }

        Operation operation(Value authored, Source source, definition::Index owner_item, const config::Config &config) {
            const auto type = value::text(value::at(authored, "type"));
            if (type == "counter") {
                const auto counter = counter_definition(authored, config.counters);
                const auto delta = serakki::counter::admit(value::integer(value::at(authored, "delta")));
                if (!delta) {
                    invalid("Counter Outcome delta is outside its allowed range.");
                }
                return Counter{counter, *delta};
            }
            if (type == "counter-transfer") {
                return Transfer{counter_definition(authored, config.counters)};
            }
            if (type == "time") {
                const auto clock = serakki::clock::admit(value::integer(value::at(authored, "timeOfDayMs")));
                if (!clock) {
                    invalid("Time Outcome must be within the game day.");
                }
                return Time{*clock};
            }
            if (type == "atmosphere") {
                const auto index =
                    atmosphere::find(config.atmospheres, uid::read(value::at(authored, "atmosphereUid")));
                if (index == kNoIndex) {
                    invalid("Atmosphere Outcome definition is missing.");
                }
                const auto duration = value::unsigned_integer(value::at(authored, "durationMs"));
                if (duration > serakki::clock::kDayMs) {
                    invalid("Atmosphere Outcome duration exceeds a game day.");
                }
                return Atmosphere{index, static_cast<std::uint32_t>(duration)};
            }
            if (type == "playlist") {
                const auto uid = uid::read(value::at(authored, "playlistUid"));
                if (!config.playlists.uids.contains(uid)) {
                    invalid("Playlist Outcome must reference an existing playlist.");
                }
                return Playlist{uid};
            }
            if (type == "remove") {
                return Remove{};
            }
            if (type == "replace") {
                return Replace{item_definition(value::at(authored, "itemUid"), config.items)};
            }
            if (type == "space") {
                return Navigation{destination(value::at(authored, "space"), config.spaces, false)};
            }
            if (type == "space-reset") {
                const auto layout = space_definition(uid::read(value::at(authored, "spaceUid")), config.spaces);
                const auto target = uid::read(authored, "targetSpaceUid");
                return Reset{layout, target == 0 ? definition::Reference{} : space_definition(target, config.spaces)};
            }
            const bool contact = source == Source::dragged || source == Source::receiver;
            if (type == "move") {
                if (contact) {
                    invalid("Move is not allowed in contact Outcomes.");
                }
                const auto target = value::find(authored, "target");
                if (!target) {
                    return Move{};
                }
                const auto selector = serakki::selector::read(*target, config);
                if (selector.kind != serakki::selector::Kind::any && !definition::found(selector.target)) {
                    invalid("Move Outcome selector definition is missing.");
                }
                return Move{selector};
            }
            if (type == "order") {
                return order(authored, contact, owner_item, config);
            }
            if (type == "item") {
                return placement(authored, source, config);
            }
            invalid("Unknown Outcome effect type.");
        }

    } // namespace

    Effect compile_effect(Value authored, Source source, definition::Index owner_item, const config::Config &config) {
        return {available(authored, owner_item, config.conditions), operation(authored, source, owner_item, config)};
    }

} // namespace serakki::outcome
