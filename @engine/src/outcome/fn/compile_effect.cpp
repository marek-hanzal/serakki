/* long-file: 315 lines; binds every authored Outcome effect and its operands to the same compiled Config. */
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

#include <array>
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
            const auto uid = uid::read(authored);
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

            const auto [type, space_uid, owner_value] = value::tuple<3>(authored);
            const auto kind = value::text(type);
            if (for_placement && kind == "parent") {
                return {DestinationKind::parent};
            }
            if (kind == "space") {
                return {DestinationKind::global,
                        Destination::Owner::self,
                        space_definition(uid::read(space_uid), spaces)};
            }
            if (kind != "inventory") {
                invalid("Invalid Outcome destination type.");
            }

            auto owner = Destination::Owner::self;
            if (for_placement) {
                const auto authored_owner = value::text(owner_value);
                if (authored_owner == "interaction-target") {
                    owner = Destination::Owner::interaction_target;
                } else if (authored_owner != "self") {
                    invalid("Invalid Outcome Inventory owner.");
                }
            }
            return {DestinationKind::inventory, owner, space_definition(uid::read(space_uid), spaces)};
        }

        Quantity quantity(Value authored) {
            const auto [min, max] = value::tuple<2>(authored);
            const auto minimum = value::unsigned_integer(min);
            const auto maximum = value::unsigned_integer(max);
            if (minimum == 0 || maximum < minimum) {
                invalid("Invalid Outcome quantity range.");
            }
            return {minimum, maximum};
        }

        Placement placement(Value authored, Source source, const config::Config &config) {
            const auto [authored_subject, authored_strategy, authored_target, authored_destination, item_uid, amount] =
                value::tuple<6>(authored);
            const auto subject = value::text(authored_subject);
            if (subject != "self" && subject != "item") {
                invalid("Invalid Item Outcome subject.");
            }
            Placement result{.is_self = subject == "self"};
            if (const auto strategy = value::optional(authored_strategy)) {
                const auto name = value::text(*strategy);
                if (name == "random") {
                    result.placement = PlacementKind::random;
                } else if (name != "drop") {
                    invalid("Invalid Item Outcome placement strategy.");
                }
            }
            if (const auto target = value::optional(authored_target)) {
                const auto [type, space_uid, target_x, target_y] = value::tuple<4>(*target);
                if (result.is_self || result.placement != PlacementKind::drop || value::text(type) != "position") {
                    invalid("Only Item Drop can specify a positioned target.");
                }
                const auto space = space_definition(uid::read(space_uid), config.spaces);
                const auto x = value::unsigned_integer(target_x);
                const auto y = value::unsigned_integer(target_y);
                const auto &layout = config.spaces.entries[space.index];
                if (x >= layout.width || y >= layout.height) {
                    invalid("Outcome target is outside its initial Space dimensions.");
                }
                result.target = SpawnTarget{space, x, y};
            }
            if (const auto dest = value::optional(authored_destination)) {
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
                if (!value::is_absent(item_uid) || !value::is_absent(amount)) {
                    invalid("Self placement has no authored Item or quantity.");
                }
            } else {
                result.item = item_definition(item_uid, config.items);
                result.quantity = quantity(amount);
            }
            return result;
        }

        Order order(Value authored, bool contact, definition::Index owner_item, const config::Config &config) {
            const auto [recipe_uid, target] = value::tuple<2>(authored);
            const auto index = recipe::find(config.recipes, uid::read(recipe_uid));
            if (index == kNoIndex) {
                invalid("Order Recipe definition is missing.");
            }
            const auto recipe_owner = config.recipes.entries[index].owner_item;
            const auto [target_type, item_uid, distance] = value::tuple<3>(target);
            const auto type = value::text(target_type);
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
            if (uid::read(item_uid) != config.items.entries[recipe_owner].uid) {
                invalid("Order Recipe must belong to the queried Item.");
            }
            return {index, query::read_reach(distance, false)};
        }

        Operation operation(
            std::string_view type,
            Value authored,
            Source source,
            definition::Index owner_item,
            const config::Config &config
        ) {
            if (type == "counter") {
                const auto [counter_uid, authored_delta] = value::tuple<2>(authored);
                const auto counter = counter_definition(counter_uid, config.counters);
                const auto delta = serakki::counter::admit(value::integer(authored_delta));
                if (!delta) {
                    invalid("Counter Outcome delta is outside its allowed range.");
                }
                return Counter{counter, *delta};
            }
            if (type == "counter-transfer") {
                return Transfer{counter_definition(value::tuple<1>(authored).front(), config.counters)};
            }
            if (type == "time") {
                const auto clock = serakki::clock::admit(value::integer(value::tuple<1>(authored).front()));
                if (!clock) {
                    invalid("Time Outcome must be within the game day.");
                }
                return Time{*clock};
            }
            if (type == "atmosphere") {
                const auto [atmosphere_uid, authored_duration] = value::tuple<2>(authored);
                const auto index = atmosphere::find(config.atmospheres, uid::read(atmosphere_uid));
                if (index == kNoIndex) {
                    invalid("Atmosphere Outcome definition is missing.");
                }
                const auto duration = value::unsigned_integer(authored_duration);
                if (duration > serakki::clock::kDayMs) {
                    invalid("Atmosphere Outcome duration exceeds a game day.");
                }
                return Atmosphere{index, static_cast<std::uint32_t>(duration)};
            }
            if (type == "playlist") {
                const auto uid = uid::read(value::tuple<1>(authored).front());
                if (!config.playlists.uids.contains(uid)) {
                    invalid("Playlist Outcome must reference an existing playlist.");
                }
                return Playlist{uid};
            }
            if (type == "remove") {
                (void)value::tuple<0>(authored);
                return Remove{};
            }
            if (type == "replace") {
                return Replace{item_definition(value::tuple<1>(authored).front(), config.items)};
            }
            if (type == "space") {
                return Navigation{destination(value::tuple<1>(authored).front(), config.spaces, false)};
            }
            if (type == "space-reset") {
                const auto [space_uid, target_uid] = value::tuple<2>(authored);
                const auto layout = space_definition(uid::read(space_uid), config.spaces);
                const auto target = uid::read_optional(target_uid);
                return Reset{layout, target == 0 ? definition::Reference{} : space_definition(target, config.spaces)};
            }
            const bool contact = source == Source::dragged || source == Source::receiver;
            if (type == "move") {
                if (contact) {
                    invalid("Move is not allowed in contact Outcomes.");
                }
                const auto target = value::optional(value::tuple<1>(authored).front());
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
        const auto [type, gate, operands] = value::tuple<3>(authored);
        return {available(gate, owner_item, config.conditions),
                operation(value::text(type), operands, source, owner_item, config)};
    }

} // namespace serakki::outcome
