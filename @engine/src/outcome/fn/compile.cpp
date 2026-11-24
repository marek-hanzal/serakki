// long-file: 461 lines; lowers one authored Outcome into its choice, roll and effect tables.
#include "outcome/fn/compile.hpp"

#include "skb3-value/fn/unsigned_integer.hpp"
#include "uid/fn/read.hpp"
#include "atmosphere/fn/find.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "query/fn/read.hpp"
#include "selector/fn/read.hpp"
#include "condition/fn/find.hpp"
#include "config/schema/config.hpp"
#include "recipe/fn/find.hpp"
#include "config/schema/slice.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/wire_error_code.hpp"
#include "clock/constant/day_ms.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/value.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "item/fn/find.hpp"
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
#include "outcome/schema/program_index.hpp"
#include "outcome/schema/quantity.hpp"
#include "outcome/schema/roll.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "placement/schema/kind.hpp"
#include "playlist/schema/catalog.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/reference.hpp"
#include "selector/schema/selector.hpp"
#include "space-destination/schema/kind.hpp"
#include "space/fn/find.hpp"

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

namespace value = skb3::value;

using serakki::error::Failure;
using serakki::error::WireErrorCode;
using serakki::definition::kNoIndex;
using skb3::value::Value;
using uid::Uid;
using DestinationKind = space::destination::Kind;
using PlacementKind = serakki::placement::Kind;

namespace {

struct InvalidOperand final : std::exception {};

/* Carries a Construct rejection past the catches for deferred operands. */
struct InvalidConfig {
    /* Diagnostic for the authored value that failed compilation. */
    const char *message;
};

[[noreturn]] void invalid_operand() { throw InvalidOperand{}; }

/* Reads a bounded integer whose failure makes the whole Config invalid. */
std::int64_t bounded_integer(Value field, std::int64_t minimum, std::int64_t maximum, const char *message) {
    if (value::is_integer(field)) {
        const auto number = value::integer(field);
        if (number >= minimum && number <= maximum) return number;
    }
    throw InvalidConfig{message};
}

} // namespace

ProgramIndex compile(
    Value authored, Source source, definition::Index owner_item, Catalog &catalog, const config::Config &config
) try {
    const bool strict = source == Source::interval;
    auto compile_operand = [strict](const auto &read) -> Compiled<decltype(read())> {
        try {
            return read();
        } catch (const Failure &) {
            if (strict) throw;
        } catch (const InvalidOperand &) {
        } catch (const std::invalid_argument &) {
        }
        if (strict) throw error::make(WireErrorCode::invalid_message, "Invalid Interval Outcome value.");
        return std::unexpected{Fault{"Invalid functional Outcome value."}};
    };
    auto checked_reference = [strict](definition::Reference ref) {
        if (strict && ref.uid != 0 && !definition::found(ref)) invalid_operand();
        return ref;
    };
    auto bind_item = [&](Uid uid) {
        return checked_reference({uid, item::find(config.items, uid)});
    };
    auto bind_space = [&](Uid uid) {
        return checked_reference({uid, space::find(config.spaces, uid)});
    };
    auto read_counter = [&](Value effect) {
        return compile_operand([&] {
            const Uid counter_uid = uid::read(value::at(effect, "counterUid"));
            return checked_reference({counter_uid, serakki::counter::find(config.counters, counter_uid)});
        });
    };
    auto read_gate = [&](Value owner_value, bool present) -> Compiled<definition::Reference> {
        return compile_operand([&] {
            if (!present) return definition::Reference{};
            const Uid uid = uid::read(owner_value, "available");
            const auto index = strict
                ? condition::find(config.conditions, owner_item, uid)
                : condition::find(config.conditions, uid);
            return checked_reference({uid, index});
        });
    };

    auto read_destination = [&](Value destination, bool for_placement) -> Destination {
        if (value::is_string(destination) && value::text(destination) == "previous")
            return {DestinationKind::previous, Destination::Owner::self, definition::Reference{}};
        const definition::Reference navigation_space = !for_placement
            ? bind_space(uid::read(value::at(destination, "spaceUid")))
            : definition::Reference{};
        const auto kind = value::text(value::at(destination, "type"));
        if (for_placement && kind == "parent")
            return {DestinationKind::parent, Destination::Owner::self, definition::Reference{}};
        if (kind == "space") {
            const definition::Reference space = for_placement
                ? bind_space(uid::read(value::at(destination, "spaceUid")))
                : navigation_space;
            return {DestinationKind::global, Destination::Owner::self, space};
        }
        if (kind == "inventory") {
            if (!for_placement) return {DestinationKind::inventory, Destination::Owner::self, navigation_space};
            const auto owner = value::text(value::at(destination, "owner"));
            if (owner != "self" && owner != "interaction-target") invalid_operand();
            if (strict && owner == "interaction-target") invalid_operand();
            return {
                DestinationKind::inventory,
                owner == "self" ? Destination::Owner::self : Destination::Owner::interaction_target,
                compile_operand([&] {
                    return bind_space(uid::read(value::at(destination, "spaceUid")));
                }),
            };
        }
        invalid_operand();
    };

    auto compile_effect = [&](Value authored_effect) -> Effect {
        Effect effect{};
        effect.available = read_gate(authored_effect, true);
        const auto tag = compile_operand([&] { return value::text(value::at(authored_effect, "type")); });
        if (!tag) {
            effect.operation = Invalid{tag.error()};
            return effect;
        }
        const auto type = *tag;
        if (type == "counter") {
            effect.operation = Counter{
                read_counter(authored_effect),
                compile_operand([&] {
                    const auto delta = serakki::counter::admit(value::integer(value::at(authored_effect, "delta")));
                    if (!delta) invalid_operand();
                    return *delta;
                }),
            };
        } else if (type == "counter-transfer") {
            effect.operation = Transfer{read_counter(authored_effect)};
        } else if (type == "time") {
            effect.operation = Time{compile_operand([&] {
                const auto clock = serakki::clock::admit(value::integer(value::at(authored_effect, "timeOfDayMs")));
                if (!clock) invalid_operand();
                return *clock;
            })};
        } else if (type == "atmosphere") {
            effect.operation = Atmosphere{
                compile_operand([&] {
                    const Uid atmosphere_uid = uid::read(value::at(authored_effect, "atmosphereUid"));
                    return checked_reference({atmosphere_uid, atmosphere::find(config.atmospheres, atmosphere_uid)});
                }),
                compile_operand([&] {
                    const auto duration = value::unsigned_integer(value::at(authored_effect, "durationMs"));
                    if (strict && duration > serakki::clock::kDayMs) invalid_operand();
                    return duration;
                }),
            };
        } else if (type == "playlist") {
            const auto playlist_uid = compile_operand([&] {
                return uid::read(value::at(authored_effect, "playlistUid"));
            });
            if (!playlist_uid || !config.playlists.uids.contains(*playlist_uid))
                throw InvalidConfig{"Playlist Outcome must reference an existing playlist."};
            effect.operation = Playlist{*playlist_uid};
        } else if (type == "remove") {
            effect.operation = Remove{};
        } else if (type == "replace") {
            effect.operation = Replace{compile_operand([&] {
                return bind_item(uid::read(value::at(authored_effect, "itemUid")));
            })};
        } else if (type == "space") {
            effect.operation = Navigation{compile_operand([&] {
                return read_destination(value::at(authored_effect, "space"), false);
            })};
        } else if (type == "space-reset") {
            effect.operation = Reset{
                compile_operand([&] {
                    return bind_space(uid::read(value::at(authored_effect, "spaceUid")));
                }),
                compile_operand([&] {
                    const auto uid = uid::read(authored_effect, "targetSpaceUid", true);
                    return bind_space(uid);
                }),
            };
        } else if (type == "move") {
            if (source == Source::interaction) {
                effect.operation = Invalid{{"Move is not allowed in interaction branches."}};
            } else {
                effect.operation = Move{compile_operand([&]() -> std::optional<serakki::selector::Selector> {
                    const auto target_value = value::find(authored_effect, "target");
                    if (!target_value || value::is_null(*target_value)) return std::nullopt;
                    const auto selector = serakki::selector::read(*target_value, config);
                    (void)checked_reference(selector.target);
                    return selector;
                })};
            }
        } else if (type == "order") {
            auto target = compile_operand([&] {
                const Value target_value = value::at(authored_effect, "target");
                OrderTarget order_target{};
                if (!value::is_object(target_value)) invalid_operand();
                const auto target_type = value::text(value::at(target_value, "type"));
                if (target_type == "self") {
                    order_target.is_self = true;
                    return order_target;
                }
                if (target_type != "query") invalid_operand();
                order_target.item = bind_item(uid::read(value::at(target_value, "itemUid")));
                order_target.reach = serakki::query::read_reach(value::at(target_value, "distance"), false);
                return order_target;
            });
            auto recipe = compile_operand([&] {
                const Uid uid = uid::read(value::at(authored_effect, "productionUid"));
                if (strict &&
                    serakki::recipe::find(config.recipes, target->is_self ? owner_item : target->item.index, uid) == kNoIndex)
                    invalid_operand();
                return uid;
            });
            effect.operation = Order{std::move(target), std::move(recipe)};
        } else if (type == "item") {
            Placement placement{};
            const auto subject = compile_operand([&] { return value::text(value::at(authored_effect, "subject")); });
            if (!subject || (*subject != "item" && *subject != "self")) {
                if (strict) invalid_operand();
                effect.operation = Invalid{{"Invalid item outcome subject."}};
                return effect;
            }
            placement.is_self = (*subject == "self");
            placement.placement = compile_operand([&] {
                const auto strategy = value::find(authored_effect, "placement");
                if (!strategy) return PlacementKind::drop;
                const auto strategy_name = value::text(*strategy);
                if (strategy_name == "drop") return PlacementKind::drop;
                if (strategy_name == "random") return PlacementKind::random;
                invalid_operand();
            });
            placement.destination = compile_operand([&]() -> std::optional<Destination> {
                const auto destination = value::find(authored_effect, "destination");
                if (!destination || value::is_null(*destination)) return std::nullopt;
                return read_destination(*destination, true);
            });
            placement.target = compile_operand([&]() -> std::optional<SpawnTarget> {
                const auto target_value = value::find(authored_effect, "target");
                if (!target_value || value::is_null(*target_value)) return std::nullopt;
                if (value::text(value::at(*target_value, "type")) != "position") invalid_operand();
                return SpawnTarget{
                    bind_space(uid::read(value::at(*target_value, "spaceUid"))),
                    value::unsigned_integer(value::at(*target_value, "x")),
                    value::unsigned_integer(value::at(*target_value, "y")),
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
                    return bind_item(uid::read(value::at(authored_effect, "itemUid")));
                });
                placement.quantity = compile_operand([&] {
                    const Value quantity = value::at(authored_effect, "quantity");
                    if (value::is_integer(quantity)) {
                        const auto count = value::unsigned_integer(quantity);
                        if (count == 0) invalid_operand();
                        return Quantity{count, count};
                    }
                    if (!value::is_object(quantity)) invalid_operand();
                    const auto minimum = value::unsigned_integer(value::at(quantity, "min"));
                    const auto maximum = value::unsigned_integer(value::at(quantity, "max"));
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

    auto compile_effects = [&](Value effects) -> Compiled<config::Slice> {
        return compile_operand([&] {
            if (!value::is_array(effects)) invalid_operand();
            const auto begin = static_cast<std::uint32_t>(catalog.effects.size());
            catalog.effects.reserve(catalog.effects.size() + value::size(effects));
            for (const auto effect : effects) catalog.effects.push_back(compile_effect(effect));
            return config::Slice{begin, static_cast<std::uint32_t>(catalog.effects.size()) - begin};
        });
    };

    auto compile_rolls = [&](Value rolls) -> Compiled<config::Slice> {
        return compile_operand([&] {
            if (!value::is_array(rolls) || value::size(rolls) == 0) invalid_operand();
            const auto begin = static_cast<std::uint32_t>(catalog.rolls.size());
            std::vector<Roll> compiled_rolls;
            compiled_rolls.reserve(value::size(rolls));
            for (const auto authored_roll : rolls) {
                Roll roll{};
                if (const auto chance = value::find(authored_roll, "chance")) {
                    roll.chance = static_cast<std::uint32_t>(bounded_integer(
                        *chance, 0, Roll::kPercentScale, "Outcome chance must be a whole percentage."
                    ));
                }
                roll.effects = compile_operand([&] {
                    return compile_effects(value::at(authored_roll, "outcome")).value();
                });
                compiled_rolls.push_back(std::move(roll));
            }
            for (auto &roll : compiled_rolls) catalog.rolls.push_back(std::move(roll));
            return config::Slice{begin, static_cast<std::uint32_t>(catalog.rolls.size()) - begin};
        });
    };

    auto compile_choice = [&](Value authored_choice, bool weighted) -> Choice {
        Choice choice{};
        choice.available = read_gate(authored_choice, weighted);
        if (weighted) {
            if (const auto weight = value::find(authored_choice, "weight")) {
                choice.weight = static_cast<std::uint8_t>(bounded_integer(
                    *weight, 1, Choice::kMaxWeight, "Outcome weight must be an integer within its allowed range."
                ));
            }
        }
        choice.form = compile_operand([&] {
            const auto form = value::text(value::at(authored_choice, "type"));
            if (form == "sequence") return Form::sequence;
            if (form == "roll") return Form::rolls;
            invalid_operand();
        });
        if (choice.form) {
            if (*choice.form == Form::sequence)
                choice.entries = compile_operand([&] {
                    auto entries = compile_effects(value::at(authored_choice, "outcome"));
                    if (!entries) invalid_operand();
                    return *entries;
                });
            else
                choice.entries = compile_operand([&] {
                    auto entries = compile_rolls(value::at(authored_choice, "roll"));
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
        const auto form = value::text(value::at(authored, "type"));
        if (form == "sequence") return Form::sequence;
        if (form == "roll") return Form::rolls;
        if (form == "roll-set") return Form::weighted;
        invalid_operand();
    });
    if (program.form) {
        if (*program.form == Form::weighted) {
            program.choices = compile_operand([&] {
                const Value sets = value::at(authored, "sets");
                if (!value::is_array(sets) || value::size(sets) == 0) invalid_operand();
                const auto begin = static_cast<std::uint32_t>(catalog.choices.size());
                std::vector<Choice> compiled_choices;
                compiled_choices.reserve(value::size(sets));
                for (const auto authored_choice : sets) compiled_choices.push_back(compile_choice(authored_choice, true));
                for (auto &choice : compiled_choices) catalog.choices.push_back(std::move(choice));
                return config::Slice{begin, static_cast<std::uint32_t>(catalog.choices.size()) - begin};
            });
        } else {
            const auto begin = static_cast<std::uint32_t>(catalog.choices.size());
            catalog.choices.push_back(compile_choice(authored, false));
            program.choices = config::Slice{begin, 1};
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
                if (!counter || !counter->counter || !definition::found(*counter->counter) || !counter->delta) {
                    all_direct = false;
                    break;
                }
            }
            program.fast_direct_counters = all_direct;
        }
    }

    const auto index = static_cast<ProgramIndex>(catalog.programs.size());
    catalog.programs.push_back(std::move(program));
    return index;
} catch (const InvalidConfig &failure) {
    throw error::make(WireErrorCode::invalid_message, failure.message);
}

}
