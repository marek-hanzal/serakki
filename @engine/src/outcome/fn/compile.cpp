// long-file: 435 lines; lowers one authored Outcome into its choice, roll and effect tables.
#include "outcome/fn/compile.hpp"

#include "atmosphere/fn/find.hpp"
#include "skb3-value/schema/value.hpp"
#include "config/config_builder.hpp"
#include "query/fn/read.hpp"
#include "selector/fn/read.hpp"
#include "condition/fn/find.hpp"
#include "config/config.hpp"
#include "recipe/fn/find.hpp"
#include "config/schema/slice.hpp"
#include "error/failure.hpp"
#include "clock/constant/day_ms.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/value.hpp"
#include "kernel/types.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/compiled.hpp"
#include "outcome/schema/destination.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/fault.hpp"
#include "outcome/schema/form.hpp"
#include "outcome/schema/operation.hpp"
#include "outcome/schema/order_target.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/quantity.hpp"
#include "outcome/schema/roll.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "placement/schema/kind.hpp"
#include "playlist/schema/catalog.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"
#include "selector/schema/selector.hpp"
#include "space-destination/schema/kind.hpp"

#include <stdexcept>
#include <cstdint>
#include <exception>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <unordered_set>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::outcome {

using neon::ConfigBuilder;
using neon::DefIdx;
using neon::DefRef;
using neon::Failure;
using neon::Slice;
using neon::WireErrorCode;
using neon::kNoDef;
using skb3::value::Value;
using uid::Uid;
using DestinationKind = space::destination::Kind;
using PlacementKind = serakki::placement::Kind;

namespace {

struct InvalidOperand final : std::exception {};

/* Playlist admission failures cross the catches for deferred operands. */
struct InvalidPlaylistUid {};

[[noreturn]] void invalid_operand() { throw InvalidOperand{}; }

} // namespace

std::uint32_t compile(
    Value authored, Source source, DefIdx owner_item, Catalog &catalog, const ConfigBuilder &builder
) try {
    const auto &config = builder.out;
    const bool strict = source == Source::interval;
    auto compile_operand = [strict](const auto &read) -> Compiled<decltype(read())> {
        try {
            return read();
        } catch (const Failure &) {
            if (strict) throw;
        } catch (const InvalidOperand &) {
        } catch (const std::invalid_argument &) {
        }
        if (strict) throw Failure(WireErrorCode::invalid_message, "Invalid Interval Outcome value.");
        return std::unexpected{Fault{"Invalid functional Outcome value."}};
    };
    auto checked_reference = [strict](DefRef ref) {
        if (strict && ref.uid != 0 && !ref.found()) invalid_operand();
        return ref;
    };
    auto read_counter = [&](Value effect) {
        return compile_operand([&] {
            const Uid counter_uid = ConfigBuilder::read_uid(effect.at("counterUid"));
            return checked_reference({counter_uid, serakki::counter::find(config.counters(), counter_uid)});
        });
    };
    auto read_gate = [&](Value owner_value, bool present) -> Compiled<DefRef> {
        return compile_operand([&] {
            if (!present) return DefRef{};
            const Uid uid = ConfigBuilder::read_opt_uid(owner_value, "available");
            const auto index = strict
                ? condition::find(config.conditions(), owner_item, uid)
                : condition::find(config.conditions(), uid);
            return checked_reference({uid, index});
        });
    };

    auto read_destination = [&](Value destination, bool for_placement) -> Destination {
        if (destination.is_string() && destination.as_string() == "previous")
            return {DestinationKind::previous, Destination::Owner::self, DefRef{}};
        const DefRef navigation_space = !for_placement
            ? checked_reference(builder.ref_space(ConfigBuilder::read_uid(destination.at("spaceUid"))))
            : DefRef{};
        const auto kind = destination.at("type").as_string();
        if (for_placement && kind == "parent") return {DestinationKind::parent, Destination::Owner::self, DefRef{}};
        if (kind == "space") {
            const DefRef space = for_placement
                ? checked_reference(builder.ref_space(ConfigBuilder::read_uid(destination.at("spaceUid"))))
                : navigation_space;
            return {DestinationKind::global, Destination::Owner::self, space};
        }
        if (kind == "inventory") {
            if (!for_placement) return {DestinationKind::inventory, Destination::Owner::self, navigation_space};
            const auto owner = destination.at("owner").as_string();
            if (owner != "self" && owner != "interaction-target") invalid_operand();
            if (strict && owner == "interaction-target") invalid_operand();
            return {
                DestinationKind::inventory,
                owner == "self" ? Destination::Owner::self : Destination::Owner::interaction_target,
                compile_operand([&] {
                    return checked_reference(builder.ref_space(ConfigBuilder::read_uid(destination.at("spaceUid"))));
                }),
            };
        }
        invalid_operand();
    };

    auto compile_effect = [&](Value authored_effect) -> Effect {
        Effect effect{};
        effect.available = read_gate(authored_effect, true);
        const auto tag = compile_operand([&] { return authored_effect.at("type").as_string(); });
        if (!tag) {
            effect.operation = Invalid{tag.error()};
            return effect;
        }
        const auto type = *tag;
        if (type == "counter") {
            effect.operation = Counter{
                read_counter(authored_effect),
                compile_operand([&] {
                    const auto delta = serakki::counter::admit(authored_effect.at("delta").as_integer());
                    if (!delta) invalid_operand();
                    return *delta;
                }),
            };
        } else if (type == "counter-transfer") {
            effect.operation = Transfer{read_counter(authored_effect)};
        } else if (type == "time") {
            effect.operation = Time{compile_operand([&] {
                const auto clock = serakki::clock::admit(authored_effect.at("timeOfDayMs").as_integer());
                if (!clock) invalid_operand();
                return *clock;
            })};
        } else if (type == "atmosphere") {
            effect.operation = Atmosphere{
                compile_operand([&] {
                    const Uid atmosphere_uid = ConfigBuilder::read_uid(authored_effect.at("atmosphereUid"));
                    return checked_reference({atmosphere_uid, atmosphere::find(config.atmospheres(), atmosphere_uid)});
                }),
                compile_operand([&] {
                    const auto duration = ConfigBuilder::read_u64(authored_effect.at("durationMs"));
                    if (strict && duration > serakki::clock::kDayMs) invalid_operand();
                    return duration;
                }),
            };
        } else if (type == "playlist") {
            const auto playlist_uid = compile_operand([&] {
                return ConfigBuilder::read_uid(authored_effect.at("playlistUid"));
            });
            if (!playlist_uid || !config.playlists().uids.contains(*playlist_uid)) throw InvalidPlaylistUid{};
            effect.operation = Playlist{*playlist_uid};
        } else if (type == "remove") {
            effect.operation = Remove{};
        } else if (type == "replace") {
            effect.operation = Replace{compile_operand([&] {
                return checked_reference(builder.ref_item(ConfigBuilder::read_uid(authored_effect.at("itemUid"))));
            })};
        } else if (type == "space") {
            effect.operation = Navigation{compile_operand([&] {
                return read_destination(authored_effect.at("space"), false);
            })};
        } else if (type == "space-reset") {
            effect.operation = Reset{
                compile_operand([&] {
                    return checked_reference(builder.ref_space(ConfigBuilder::read_uid(authored_effect.at("spaceUid"))));
                }),
                compile_operand([&] {
                    const auto uid = ConfigBuilder::read_opt_uid(authored_effect, "targetSpaceUid", true);
                    return checked_reference(builder.ref_space(uid));
                }),
            };
        } else if (type == "move") {
            if (source == Source::interaction) {
                effect.operation = Invalid{{"Move is not allowed in interaction branches."}};
            } else {
                effect.operation = Move{compile_operand([&]() -> std::optional<serakki::selector::Selector> {
                    const auto target_value = authored_effect.find("target");
                    if (!target_value || target_value->is_null()) return std::nullopt;
                    const auto selector = serakki::selector::read(*target_value, builder);
                    (void)checked_reference(selector.target);
                    return selector;
                })};
            }
        } else if (type == "order") {
            auto target = compile_operand([&] {
                const Value target_value = authored_effect.at("target");
                OrderTarget order_target{};
                if (!target_value.is_object()) invalid_operand();
                const auto target_type = target_value.at("type").as_string();
                if (target_type == "self") {
                    order_target.is_self = true;
                    return order_target;
                }
                if (target_type != "query") invalid_operand();
                order_target.item = checked_reference(builder.ref_item(ConfigBuilder::read_uid(target_value.at("itemUid"))));
                order_target.reach = serakki::query::read_reach(target_value.at("distance"), false);
                return order_target;
            });
            auto recipe = compile_operand([&] {
                const Uid uid = ConfigBuilder::read_uid(authored_effect.at("productionUid"));
                if (strict &&
                    serakki::recipe::find(config.recipes(), target->is_self ? owner_item : target->item.idx, uid) == kNoDef)
                    invalid_operand();
                return uid;
            });
            effect.operation = Order{std::move(target), std::move(recipe)};
        } else if (type == "item") {
            Placement placement{};
            const auto subject = compile_operand([&] { return authored_effect.at("subject").as_string(); });
            if (!subject || (*subject != "item" && *subject != "self")) {
                if (strict) invalid_operand();
                effect.operation = Invalid{{"Invalid item outcome subject."}};
                return effect;
            }
            placement.is_self = (*subject == "self");
            placement.placement = compile_operand([&] {
                const auto strategy = authored_effect.find("placement");
                if (!strategy) return PlacementKind::drop;
                const auto strategy_name = strategy->as_string();
                if (strategy_name == "drop") return PlacementKind::drop;
                if (strategy_name == "random") return PlacementKind::random;
                invalid_operand();
            });
            placement.destination = compile_operand([&]() -> std::optional<Destination> {
                const auto destination = authored_effect.find("destination");
                if (!destination || destination->is_null()) return std::nullopt;
                return read_destination(*destination, true);
            });
            placement.target = compile_operand([&]() -> std::optional<SpawnTarget> {
                const auto target_value = authored_effect.find("target");
                if (!target_value || target_value->is_null()) return std::nullopt;
                if (target_value->at("type").as_string() != "position") invalid_operand();
                return SpawnTarget{
                    checked_reference(builder.ref_space(ConfigBuilder::read_uid(target_value->at("spaceUid")))),
                    ConfigBuilder::read_u64(target_value->at("x")),
                    ConfigBuilder::read_u64(target_value->at("y")),
                };
            });
            if (strict) {
                const auto &destination = *placement.destination;
                if (*placement.target && (destination || placement.is_self || *placement.placement != PlacementKind::drop))
                    invalid_operand();
                if (placement.is_self && destination && destination->kind == DestinationKind::inventory)
                    invalid_operand();
            }
            if (!placement.is_self) {
                placement.item = compile_operand([&] {
                    return checked_reference(builder.ref_item(ConfigBuilder::read_uid(authored_effect.at("itemUid"))));
                });
                placement.quantity = compile_operand([&] {
                    const Value quantity = authored_effect.at("quantity");
                    if (quantity.is_integer()) {
                        const auto count = ConfigBuilder::read_u64(quantity);
                        if (count == 0) invalid_operand();
                        return Quantity{count, count};
                    }
                    if (!quantity.is_object()) invalid_operand();
                    const auto minimum = ConfigBuilder::read_u64(quantity.at("min"));
                    const auto maximum = ConfigBuilder::read_u64(quantity.at("max"));
                    if (minimum == 0 || maximum < minimum) invalid_operand();
                    return Quantity{minimum, maximum};
                });
            }
            effect.operation = std::move(placement);
        } else {
            if (strict) invalid_operand();
            effect.operation = Invalid{{"Unknown Outcome type."}};
        }
        return effect;
    };

    auto compile_effects = [&](Value effects) -> Compiled<Slice> {
        return compile_operand([&] {
            if (!effects.is_array()) invalid_operand();
            const auto begin = static_cast<std::uint32_t>(catalog.effects.size());
            catalog.effects.reserve(catalog.effects.size() + effects.size());
            for (const auto effect : effects) catalog.effects.push_back(compile_effect(effect));
            return Slice{begin, static_cast<std::uint32_t>(catalog.effects.size()) - begin};
        });
    };

    auto compile_rolls = [&](Value rolls) -> Compiled<Slice> {
        return compile_operand([&] {
            if (!rolls.is_array() || rolls.size() == 0) invalid_operand();
            const auto begin = static_cast<std::uint32_t>(catalog.rolls.size());
            std::vector<Roll> compiled_rolls;
            compiled_rolls.reserve(rolls.size());
            for (const auto authored_roll : rolls) {
                Roll roll{};
                roll.chance = compile_operand([&] {
                    const auto chance = authored_roll.find("chance");
                    if (!chance) return Roll::kPercentScale;
                    const auto percent = ConfigBuilder::read_u64(*chance);
                    if (percent > Roll::kPercentScale) invalid_operand();
                    return static_cast<std::uint32_t>(percent);
                });
                roll.effects = compile_operand([&] { return compile_effects(authored_roll.at("outcome")).value(); });
                compiled_rolls.push_back(std::move(roll));
            }
            for (auto &roll : compiled_rolls) catalog.rolls.push_back(std::move(roll));
            return Slice{begin, static_cast<std::uint32_t>(catalog.rolls.size()) - begin};
        });
    };

    auto compile_choice = [&](Value authored_choice, bool weighted) -> Choice {
        Choice choice{};
        choice.available = read_gate(authored_choice, weighted);
        if (weighted) choice.weight = compile_operand([&] {
            const auto encoded = authored_choice.find("weight");
            if (!encoded) return std::uint8_t{1};
            const auto weight = ConfigBuilder::read_u64(*encoded);
            if (weight == 0 || weight > Choice::kMaxWeight) invalid_operand();
            return static_cast<std::uint8_t>(weight);
        });
        choice.form = compile_operand([&] {
            const auto form = authored_choice.at("type").as_string();
            if (form == "sequence") return Form::sequence;
            if (form == "roll") return Form::rolls;
            invalid_operand();
        });
        if (choice.form) {
            if (*choice.form == Form::sequence)
                choice.entries = compile_operand([&] {
                    auto entries = compile_effects(authored_choice.at("outcome"));
                    if (!entries) invalid_operand();
                    return *entries;
                });
            else
                choice.entries = compile_operand([&] {
                    auto entries = compile_rolls(authored_choice.at("roll"));
                    if (!entries) invalid_operand();
                    return *entries;
                });
        } else {
            choice.entries = std::unexpected{choice.form.error()};
        }
        return choice;
    };

    Program program{};
    program.available = read_gate(authored, source != Source::production);
    program.form = compile_operand([&] {
        const auto form = authored.at("type").as_string();
        if (form == "sequence") return Form::sequence;
        if (form == "roll") return Form::rolls;
        if (form == "roll-set") return Form::weighted;
        invalid_operand();
    });
    if (program.form) {
        if (*program.form == Form::weighted) {
            program.choices = compile_operand([&] {
                const Value sets = authored.at("sets");
                if (!sets.is_array() || sets.size() == 0) invalid_operand();
                const auto begin = static_cast<std::uint32_t>(catalog.choices.size());
                std::vector<Choice> compiled_choices;
                compiled_choices.reserve(sets.size());
                for (const auto authored_choice : sets) compiled_choices.push_back(compile_choice(authored_choice, true));
                for (auto &choice : compiled_choices) catalog.choices.push_back(std::move(choice));
                return Slice{begin, static_cast<std::uint32_t>(catalog.choices.size()) - begin};
            });
        } else {
            const auto begin = static_cast<std::uint32_t>(catalog.choices.size());
            catalog.choices.push_back(compile_choice(authored, false));
            program.choices = Slice{begin, 1};
        }
    } else {
        program.choices = std::unexpected{program.form.error()};
    }

    if (program.available && program.available->uid == 0 && program.form && *program.form == Form::sequence &&
        program.choices && program.choices->count == 1) {
        const auto &choice = catalog.choices[program.choices->begin];
        if (choice.entries) {
            const auto entries = *choice.entries;
            bool all_direct = true;
            for (const auto &effect : std::span<const Effect>(catalog.effects).subspan(entries.begin, entries.count)) {
                if (!effect.available || effect.available->uid != 0) {
                    all_direct = false;
                    break;
                }
                const auto *counter = std::get_if<Counter>(&effect.operation);
                if (!counter || !counter->counter || !counter->counter->found() || !counter->delta) {
                    all_direct = false;
                    break;
                }
            }
            program.fast_direct_counters = all_direct;
        }
    }

    const auto index = static_cast<std::uint32_t>(catalog.programs.size());
    catalog.programs.push_back(std::move(program));
    return index;
} catch (const InvalidPlaylistUid &) {
    throw Failure(WireErrorCode::invalid_message, "Playlist Outcome must reference an existing playlist.");
}

}
