#include "outcome/fn/compile.hpp"

#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "outcome/fn/available.hpp"
#include "outcome/fn/compile_effect.hpp"
#include "outcome/schema/authored.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/form.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/program_index.hpp"
#include "outcome/schema/roll.hpp"
#include "outcome/schema/source.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"

#include <algorithm>
#include <array>
#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <variant>
#include <vector>

namespace serakki::outcome {

    struct Counter;

    namespace value = skb3::value;

    using definition::kNoIndex;
    using error::WireErrorCode;
    using skb3::value::Value;

    namespace {

        /* Rejects plan shapes and odds at the same boundary as the definition catalogs. */
        [[noreturn]] void invalid(const char *message) {
            throw error::make(WireErrorCode::invalid_message, message);
        }

        Authored read(Value row) {
            const auto [kind, gate, weight, sequence, rolls, sets] = value::tuple<6>(row);
            return {kind, gate, weight, sequence, rolls, sets};
        }

        Form form(Value authored) {
            const auto type = value::text(authored);
            if (type == "sequence") {
                return Form::sequence;
            }
            if (type == "roll") {
                return Form::rolls;
            }
            if (type == "roll-set") {
                return Form::weighted;
            }
            invalid("Unknown Outcome plan type.");
        }

        std::uint64_t bounded(Value authored, std::uint64_t minimum, std::uint64_t maximum, const char *message) {
            const auto number = value::unsigned_integer(authored);
            if (number < minimum || number > maximum) {
                invalid(message);
            }
            return number;
        }

    } // namespace

    ProgramIndex compile(
        Value authored,
        Source source,
        definition::Index owner_item,
        Catalog &catalog,
        const config::Config &config
    ) {
        return compile(read(authored), source, owner_item, catalog, config);
    }

    ProgramIndex compile(
        const Authored &authored,
        Source source,
        definition::Index owner_item,
        Catalog &catalog,
        const config::Config &config
    ) {
        auto compile_effects = [&](Value effects) -> config::Slice {
            if (!value::is_array(effects)) {
                invalid("Outcome effects must be an array.");
            }
            const auto begin = static_cast<std::uint32_t>(catalog.effects.size());
            catalog.effects.reserve(catalog.effects.size() + value::size(effects));
            for (const auto effect : effects) {
                catalog.effects.push_back(compile_effect(effect, source, owner_item, config));
            }
            return {begin, value::size(effects)};
        };

        auto compile_entries = [&](Form branch_form, const Authored &branch) -> config::Slice {
            if (branch_form == Form::sequence) {
                return compile_effects(branch.sequence);
            }
            if (branch_form != Form::rolls) {
                invalid("An Outcome set must be a sequence or rolls.");
            }

            if (!value::is_array(branch.rolls) || value::size(branch.rolls) == 0) {
                invalid("Outcome rolls must be a nonempty array.");
            }
            const config::Slice entries{static_cast<std::uint32_t>(catalog.rolls.size()), value::size(branch.rolls)};
            for (const auto authored_roll : branch.rolls) {
                const auto [authored_chance, effects] = value::tuple<2>(authored_roll);
                Roll roll;
                if (const auto chance = value::optional(authored_chance)) {
                    roll.chance = static_cast<std::uint32_t>(
                        bounded(*chance, 0, Roll::kPercentScale, "Outcome chance must be a whole percentage.")
                    );
                }
                roll.effects = compile_effects(effects);
                if (roll.effects.count == 0) {
                    invalid("An Outcome roll needs at least one effect.");
                }
                catalog.rolls.push_back(roll);
            }
            return entries;
        };

        if (source == Source::production && !value::is_absent(authored.gate)) {
            invalid("Recipe completion plans put Conditions on their sets or effects.");
        }
        Program program{
            .available_idx =
                source == Source::production ? kNoIndex : available(authored.gate, owner_item, config.conditions),
        };
        const auto authored_form = form(authored.kind);
        program.choices.begin = static_cast<std::uint32_t>(catalog.choices.size());
        if (authored_form == Form::weighted) {
            if (!value::is_array(authored.sets) || value::size(authored.sets) == 0) {
                invalid("Outcome sets must be a nonempty array.");
            }
            for (const auto row : authored.sets) {
                const auto branch = read(row);
                Choice choice{.form = form(branch.kind)};
                choice.available_idx = available(branch.gate, owner_item, config.conditions);
                if (const auto weight = value::optional(branch.weight)) {
                    choice.weight = static_cast<std::uint8_t>(
                        bounded(*weight, 1, Choice::kMaxWeight, "Outcome weight is outside its allowed range.")
                    );
                }
                choice.entries = compile_entries(choice.form, branch);
                catalog.choices.push_back(choice);
            }
            program.choices.count = value::size(authored.sets);

            const auto choices =
                std::span<const Choice>(catalog.choices).subspan(program.choices.begin, program.choices.count);
            const auto gated = [](const Choice &choice) {
                return choice.available_idx != kNoIndex;
            };
            if (std::ranges::any_of(choices, gated)) {
                program.selection = Program::Selection::gated;
            } else if (choices.size() > 1) {
                program.selection = Program::Selection::precomputed;
                program.weights_begin = static_cast<definition::Index>(catalog.weights.size());
                std::uint64_t total = 0;
                for (const auto &choice : choices) {
                    total += choice.weight;
                    catalog.weights.push_back(total);
                }
            }
        } else {
            catalog.choices.push_back({.form = authored_form, .entries = compile_entries(authored_form, authored)});
            program.choices.count = 1;
        }

        if (program.available_idx == kNoIndex && authored_form == Form::sequence) {
            const auto entries = catalog.choices[program.choices.begin].entries;
            program.fast_direct_counters = std::ranges::all_of(
                std::span<const Effect>(catalog.effects).subspan(entries.begin, entries.count),
                [](const Effect &effect) {
                    return effect.available_idx == kNoIndex && std::holds_alternative<Counter>(effect.operation);
                }
            );
        }

        const auto index = static_cast<ProgramIndex>(catalog.programs.size());
        catalog.programs.push_back(program);
        return index;
    }

} // namespace serakki::outcome
