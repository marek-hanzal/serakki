// long-file: 335 lines; selects one Outcome's effects in the order that determines deferred errors and random draws.
#include "outcome-plan/fn/select.hpp"

#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "recipe/fn/find.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/compiled.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/form.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/roll.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "space-destination/schema/kind.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/wire_error_code.hpp"
#include "error/schema/failure_ref.hpp"
#include "identity/schema/identity.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"
#include "move/schema/selection.hpp"
#include "outcome-plan/fn/candidates.hpp"
#include "outcome-plan/fn/destination.hpp"
#include "outcome-plan/fn/require.hpp"
#include "outcome-plan/schema/atmosphere.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome-plan/schema/navigation.hpp"
#include "outcome-plan/schema/order.hpp"
#include "outcome-plan/schema/placement.hpp"
#include "outcome-plan/schema/playlist.hpp"
#include "outcome-plan/schema/remove.hpp"
#include "outcome-plan/schema/replace.hpp"
#include "outcome-plan/schema/reset.hpp"
#include "outcome-plan/schema/time.hpp"
#include "outcome-plan/schema/transfer.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "outcome-plan/schema/order_candidate.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "random/fn/below.hpp"
#include "random/fn/integer.hpp"
#include "item/schema/items.hpp"
#include "undo/schema/pin.hpp"
#include "session/schema/session.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/reference.hpp"
#include "item/schema/definition.hpp"
#include "config/schema/slice.hpp"
#include "item/schema/catalog.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>
#include <memory>

namespace serakki::outcome {
struct Atmosphere;
struct Counter;
struct Invalid;
struct Move;
struct Navigation;
struct Order;
struct Placement;
struct Playlist;
struct Remove;
struct Replace;
struct Reset;
struct Time;
struct Transfer;
}

namespace serakki::outcome::plan {

using serakki::error::FailureField;
using serakki::error::WireErrorCode;
using BoardLocation = serakki::board::location::Location;
using serakki::identity::Identity;
using serakki::undo::Pin;
using serakki::uid::Uid;

void select(
    const outcome::Program &program,
    const Context &context,
    serakki::random::State &random,
    serakki::condition::Scratch &condition_scratch,
    Scratch &scratch,
    Plan &plan
) {
    plan.effects.clear();
    plan.order_candidates.clear();
    const auto &condition = context.condition;
    plan.population_mark = condition.population_mark;
    plan.self_mark = condition.self_mark;
    plan.context_mark = condition.context_mark;
    plan.origin = condition.origin.value_or(BoardLocation{});

    auto &session = condition.session;
    const auto &config = *session.config;
    const auto &catalog = config.outcomes;

    /* Capture Self from its own snapshot before evaluating any branch. */
    Identity self_id = 0;
    definition::Reference self_def{};
    if (condition.self_slot != slot::kNoSlot) {
        Pin self_pin(session, condition.self_mark);
        const auto &items = session.items;
        self_id = items.ids[condition.self_slot];
        if (self_id != 0) {
            const definition::Index index = items.definitions[condition.self_slot];
            self_def = {config.items.entries[index].uid, index};
        }
    }
    plan.origin_item = self_id;
    plan.owner_def = self_def;

    const auto available = [&](const outcome::Compiled<definition::Reference> &gate) -> bool {
        const definition::Reference reference = require(gate);
        return reference.uid == 0 || serakki::condition::evaluate(reference, condition, condition_scratch).active;
    };

    /*
     * Sequence and rolls use the single compiled branch. Weighted selection
     * evaluates availability in authored order and draws only with a choice.
     */
    const auto form = require(program.form);
    const auto choice_range = require(program.choices);
    const auto choices = std::span<const outcome::Choice>(catalog.choices).subspan(
        choice_range.begin, choice_range.count
    );
    const outcome::Choice *chosen = nullptr;
    if (form != outcome::Form::weighted) {
        chosen = choices.empty() ? nullptr : &choices.front();
    } else {
        auto &eligible = scratch.eligible;
        eligible.clear();
        for (const auto &choice : choices) {
            if (available(choice.available)) eligible.push_back(&choice);
        }
        if (eligible.empty()) return;
        if (eligible.size() == 1) {
            chosen = eligible.front();
        } else {
            std::uint64_t total = 0;
            for (const auto *choice : eligible) total += require(choice->weight);
            const auto ticket = serakki::random::below(random, total);
            std::uint64_t boundary = 0;
            chosen = eligible.back();
            for (const auto *choice : eligible) {
                boundary += require(choice->weight);
                if (ticket < boundary) {
                    chosen = choice;
                    break;
                }
            }
        }
    }
    if (!chosen) return;

    const auto resolve_effect = [&](const outcome::Effect &instruction) {
        if (!available(instruction.available)) return;
        std::visit(
            [&](const auto &operation) {
                using Operation = std::decay_t<decltype(operation)>;
                if constexpr (std::is_same_v<Operation, outcome::Invalid>) {
                    throw error::make(WireErrorCode::invalid_runtime, operation.fault.message);
                } else if constexpr (std::is_same_v<Operation, outcome::Counter>) {
                    require_self(self_id);
                    const definition::Reference counter = require(operation.counter);
                    if (!definition::found(counter)) {
                        throw error::make(
                            WireErrorCode::counter_evaluation,
                            {{FailureField::item_id, self_id},
                             {FailureField::counter_uid, counter.uid},
                             {FailureField::reason, "missing-counter"}},
                            "Counter is missing from the project config."
                        );
                    }
                    plan.effects.emplace_back(Counter{self_id, self_def.uid, counter, require(operation.delta)});
                } else if constexpr (std::is_same_v<Operation, outcome::Transfer>) {
                    require_self(self_id);
                    const definition::Reference counter = require(operation.counter);
                    if (!definition::found(counter)) {
                        throw error::make(
                            WireErrorCode::counter_evaluation,
                            {{FailureField::counter_uid, counter.uid},
                             {FailureField::reason, "missing-counter"}},
                            "Transferred Counter is missing from the project config."
                        );
                    }
                    plan.effects.emplace_back(Transfer{self_id, counter});
                } else if constexpr (std::is_same_v<Operation, outcome::Time>) {
                    plan.effects.emplace_back(Time{require(operation.time)});
                } else if constexpr (std::is_same_v<Operation, outcome::Atmosphere>) {
                    const auto &origin = require_origin(condition.origin);
                    const definition::Reference atmosphere = require(operation.atmosphere);
                    const auto duration_ms = require(operation.duration_ms);
                    plan.effects.emplace_back(Atmosphere{origin.space, atmosphere.uid, duration_ms});
                } else if constexpr (std::is_same_v<Operation, outcome::Playlist>) {
                    plan.effects.emplace_back(Playlist{operation.playlist_uid});
                } else if constexpr (std::is_same_v<Operation, outcome::Remove>) {
                    require_self(self_id);
                    plan.effects.emplace_back(Remove{self_id});
                } else if constexpr (std::is_same_v<Operation, outcome::Replace>) {
                    require_self(self_id);
                    const definition::Reference item = require(operation.item);
                    if (!definition::found(item)) {
                        throw error::make(
                            WireErrorCode::item_not_found,
                            {{FailureField::item_uid, item.uid}},
                            "Replace Item definition is missing."
                        );
                    }
                    plan.effects.emplace_back(Replace{self_id, item});
                } else if constexpr (std::is_same_v<Operation, outcome::Navigation>) {
                    plan.effects.emplace_back(Navigation{destination(require(operation.destination), context, self_id)});
                } else if constexpr (std::is_same_v<Operation, outcome::Reset>) {
                    const definition::Reference layout = require(operation.space);
                    const definition::Reference target = require(operation.target_space);
                    if (target.uid != 0) {
                        plan.effects.emplace_back(Reset{layout, 0, target});
                    } else {
                        const auto &origin = require_origin(condition.origin);
                        plan.effects.emplace_back(Reset{layout, origin.space, {}});
                    }
                } else if constexpr (std::is_same_v<Operation, outcome::Move>) {
                    require_self(self_id);
                    plan.effects.emplace_back(serakki::move::Selection{self_id, self_def, require(operation.target)});
                } else if constexpr (std::is_same_v<Operation, outcome::Order>) {
                    const Uid recipe_uid = require(operation.recipe_uid);
                    const auto target = require(operation.target);
                    Order order{};
                    order.is_self = target.is_self;
                    order.recipe_uid = recipe_uid;
                    order.candidate_begin = static_cast<std::uint32_t>(plan.order_candidates.size());
                    if (target.is_self) {
                        require_self(self_id);
                        order.self_id = self_id;
                        if (serakki::recipe::find(config.recipes, self_def.index, recipe_uid) == definition::kNoIndex) {
                            throw error::make(
                                WireErrorCode::order_reference,
                                {{FailureField::item_uid, self_def.uid},
                                 {FailureField::production_uid, recipe_uid}},
                                "Order recipe is missing on Self."
                            );
                        }
                        plan.order_candidates.push_back({self_id, self_def.index, plan.origin});
                    } else {
                        const auto &origin = require_origin(condition.origin);
                        if (!definition::found(target.item) ||
                            serakki::recipe::find(config.recipes, target.item.index, recipe_uid) == definition::kNoIndex) {
                            throw error::make(
                                WireErrorCode::order_reference,
                                {{FailureField::item_uid, target.item.uid},
                                 {FailureField::production_uid, recipe_uid}},
                                "The selected Item has no referenced Production."
                            );
                        }
                        Pin population_pin(session, condition.population_mark);
                        candidates(session, origin, target, plan.order_candidates);
                    }
                    order.candidate_count = static_cast<std::uint32_t>(plan.order_candidates.size()) - order.candidate_begin;
                    plan.effects.emplace_back(order);
                } else if constexpr (std::is_same_v<Operation, outcome::Placement>) {
                    Placement placement{};
                    placement.is_self = operation.is_self;
                    placement.placement = require(operation.placement);
                    const auto &dest = require(operation.destination);
                    const auto &target = require(operation.target);
                    if (dest && target)
                        throw error::make(WireErrorCode::invalid_runtime, "Item outcome cannot specify both destination and target.");
                    if (operation.is_self) {
                        require_self(self_id);
                        placement.self_id = self_id;
                        placement.quantity = 1;
                    } else {
                        placement.item = require(operation.item);
                        const auto range = require(operation.quantity);
                        placement.quantity = range.minimum == range.maximum
                            ? range.minimum
                            : serakki::random::integer(random, range.minimum, range.maximum);
                    }
                    if (dest) {
                        placement.dest = destination(*dest, context, self_id);
                        if (operation.is_self && placement.dest->kind == serakki::space::destination::Kind::inventory &&
                            placement.dest->owner_is_self) {
                            throw error::make(
                                WireErrorCode::invalid_runtime,
                                "Self relocation cannot target Self Inventory."
                            );
                        }
                    }
                    if (target) placement.target = *target;
                    placement.origin_item = self_id;
                    placement.anchor = context.placement_anchor;
                    plan.effects.emplace_back(std::move(placement));
                }
            },
            instruction.operation
        );
    };

    const auto branch_form = require(chosen->form);
    const auto entries = require(chosen->entries);
    if (branch_form == outcome::Form::sequence) {
        const auto effects = std::span<const outcome::Effect>(catalog.effects).subspan(entries.begin, entries.count);
        for (const auto &effect : effects) resolve_effect(effect);
    } else if (branch_form == outcome::Form::rolls) {
        const auto rolls = std::span<const outcome::Roll>(catalog.rolls).subspan(entries.begin, entries.count);
        for (const auto &roll : rolls) {
            const auto percent = require(roll.chance);
            if (percent == outcome::Roll::kPercentScale ||
                (percent != 0 && serakki::random::below(random, outcome::Roll::kPercentScale) < percent)) {
                const auto range = require(roll.effects);
                const auto effects = std::span<const outcome::Effect>(catalog.effects).subspan(range.begin, range.count);
                for (const auto &effect : effects) resolve_effect(effect);
            }
        }
    } else {
        throw error::make(WireErrorCode::invalid_runtime, "Selected Outcome group is invalid.");
    }
}

}
