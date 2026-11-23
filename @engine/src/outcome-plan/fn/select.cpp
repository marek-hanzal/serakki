// long-file: 297 lines; selects one Outcome's effects in the order that determines deferred errors and random draws.
#include "outcome-plan/fn/select.hpp"

#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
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
#include "runtime-item/schema/items.hpp"
#include "runtime-undo/service/rewind_guard.hpp"
#include "runtime/service/runtime.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"
#include "item/schema/definition.hpp"
#include "config/schema/slice.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <string>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::outcome::plan {

using neon::DefIdx;
using neon::DefRef;
using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;
using BoardLocation = serakki::board::location::Location;
using serakki::identity::Identity;
using serakki::runtime::undo::RewindGuard;
using serakki::uid::Uid;

void select(
    const neon::OutcomeProgram &program,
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

    auto &runtime = condition.runtime;
    const auto &config = runtime.config();

    /* Capture Self from its own snapshot before evaluating any branch. */
    Identity self_id = 0;
    DefRef self_def{};
    if (condition.self_slot != neon::kNoSlot) {
        RewindGuard rewind(runtime, condition.self_mark);
        const auto &items = runtime.items();
        self_id = items.id(condition.self_slot);
        if (self_id != 0) {
            const DefIdx index = items.definition_index(condition.self_slot);
            self_def = {config.item(index).uid, index};
        }
    }
    plan.origin_item = self_id;
    plan.owner_def = self_def;

    const auto available = [&](const neon::Compiled<DefRef> &gate) -> bool {
        const DefRef reference = require(gate);
        return reference.uid == 0 || serakki::condition::evaluate(reference, condition, condition_scratch).active;
    };

    /*
     * Sequence and rolls use the single compiled branch. Weighted selection
     * evaluates availability in authored order and draws only with a choice.
     */
    const auto form = require(program.form);
    const auto choices = config.choices(require(program.choices));
    const neon::ChoiceBranch *chosen = nullptr;
    if (form != neon::OutcomeForm::weighted) {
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

    const auto resolve_effect = [&](const neon::EffectInstr &instruction) {
        if (!available(instruction.available)) return;
        std::visit(
            [&](const auto &operation) {
                using Operation = std::decay_t<decltype(operation)>;
                if constexpr (std::is_same_v<Operation, neon::InvalidEff>) {
                    throw Failure(WireErrorCode::invalid_runtime, operation.fault.message);
                } else if constexpr (std::is_same_v<Operation, neon::CounterEff>) {
                    require_self(self_id);
                    const DefRef counter = require(operation.counter);
                    if (!counter.found()) {
                        throw Failure(
                            WireErrorCode::counter_evaluation,
                            {{FailureField::item_id, self_id},
                             {FailureField::counter_uid, counter.uid},
                             {FailureField::reason, "missing-counter"}},
                            "Counter is missing from the project config."
                        );
                    }
                    plan.effects.emplace_back(Counter{self_id, self_def.uid, counter, require(operation.delta)});
                } else if constexpr (std::is_same_v<Operation, neon::TransferEff>) {
                    require_self(self_id);
                    const DefRef counter = require(operation.counter);
                    if (!counter.found()) {
                        throw Failure(
                            WireErrorCode::counter_evaluation,
                            {{FailureField::counter_uid, counter.uid},
                             {FailureField::reason, "missing-counter"}},
                            "Transferred Counter is missing from the project config."
                        );
                    }
                    plan.effects.emplace_back(Transfer{self_id, counter});
                } else if constexpr (std::is_same_v<Operation, neon::ClockEff>) {
                    plan.effects.emplace_back(Time{require(operation.time)});
                } else if constexpr (std::is_same_v<Operation, neon::AtmoEff>) {
                    const auto &origin = require_origin(condition.origin);
                    const DefRef atmosphere = require(operation.atmosphere);
                    const auto duration_ms = require(operation.duration_ms);
                    plan.effects.emplace_back(Atmosphere{origin.space, atmosphere.uid, duration_ms});
                } else if constexpr (std::is_same_v<Operation, neon::PlaylistEff>) {
                    plan.effects.emplace_back(Playlist{operation.playlist_uid});
                } else if constexpr (std::is_same_v<Operation, neon::RemoveEff>) {
                    require_self(self_id);
                    plan.effects.emplace_back(Remove{self_id});
                } else if constexpr (std::is_same_v<Operation, neon::ReplaceEff>) {
                    require_self(self_id);
                    const DefRef item = require(operation.item);
                    if (!item.found()) {
                        throw Failure(
                            WireErrorCode::item_not_found,
                            {{FailureField::item_uid, item.uid}},
                            "Replace Item definition is missing."
                        );
                    }
                    plan.effects.emplace_back(Replace{self_id, item});
                } else if constexpr (std::is_same_v<Operation, neon::SpaceNavEff>) {
                    plan.effects.emplace_back(Navigation{destination(require(operation.dest), context, self_id)});
                } else if constexpr (std::is_same_v<Operation, neon::SpaceResetEff>) {
                    const DefRef layout = require(operation.space);
                    const DefRef target = require(operation.target_space);
                    if (target.uid != 0) {
                        plan.effects.emplace_back(Reset{layout, 0, target});
                    } else {
                        const auto &origin = require_origin(condition.origin);
                        plan.effects.emplace_back(Reset{layout, origin.space, {}});
                    }
                } else if constexpr (std::is_same_v<Operation, neon::MoveEff>) {
                    require_self(self_id);
                    plan.effects.emplace_back(serakki::move::Selection{self_id, self_def, require(operation.target)});
                } else if constexpr (std::is_same_v<Operation, neon::OrderEff>) {
                    const Uid recipe_uid = require(operation.recipe_uid);
                    const auto target = require(operation.target);
                    Order order{};
                    order.is_self = target.is_self;
                    order.recipe_uid = recipe_uid;
                    order.candidate_begin = static_cast<std::uint32_t>(plan.order_candidates.size());
                    if (target.is_self) {
                        require_self(self_id);
                        order.self_id = self_id;
                        if (config.find_recipe(self_def.idx, recipe_uid) == neon::kNoDef) {
                            throw Failure(
                                WireErrorCode::order_reference,
                                {{FailureField::item_uid, self_def.uid},
                                 {FailureField::production_uid, recipe_uid}},
                                "Order recipe is missing on Self."
                            );
                        }
                        plan.order_candidates.push_back({self_id, self_def.idx, plan.origin});
                    } else {
                        const auto &origin = require_origin(condition.origin);
                        if (!target.item.found() || config.find_recipe(target.item.idx, recipe_uid) == neon::kNoDef) {
                            throw Failure(
                                WireErrorCode::order_reference,
                                {{FailureField::item_uid, target.item.uid},
                                 {FailureField::production_uid, recipe_uid}},
                                "The selected Item has no referenced Production."
                            );
                        }
                        RewindGuard rewind(runtime, condition.population_mark);
                        candidates(runtime, origin, target, plan.order_candidates);
                    }
                    order.candidate_count = static_cast<std::uint32_t>(plan.order_candidates.size()) - order.candidate_begin;
                    plan.effects.emplace_back(order);
                } else if constexpr (std::is_same_v<Operation, neon::ItemEff>) {
                    Placement placement{};
                    placement.is_self = operation.is_self;
                    placement.placement = require(operation.placement);
                    const auto &dest = require(operation.dest);
                    const auto &target = require(operation.target);
                    if (dest && target)
                        throw Failure(WireErrorCode::invalid_runtime, "Item outcome cannot specify both destination and target.");
                    if (operation.is_self) {
                        require_self(self_id);
                        placement.self_id = self_id;
                        placement.quantity = 1;
                    } else {
                        placement.item = require(operation.item);
                        const auto range = require(operation.qty);
                        placement.quantity = range.min_q == range.max_q
                            ? range.min_q
                            : serakki::random::integer(random, range.min_q, range.max_q);
                    }
                    if (dest) {
                        placement.dest = destination(*dest, context, self_id);
                        if (operation.is_self && placement.dest->kind == neon::DestKind::inventory &&
                            placement.dest->owner_is_self) {
                            throw Failure(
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
            instruction.body
        );
    };

    const auto branch_form = require(chosen->form);
    const auto entries = require(chosen->entries);
    if (branch_form == neon::OutcomeForm::sequence) {
        for (const auto &effect : config.effects(entries)) resolve_effect(effect);
    } else if (branch_form == neon::OutcomeForm::rolls) {
        for (const auto &roll : config.chances(entries)) {
            const auto percent = require(roll.chance);
            if (percent == neon::ChanceGroup::kPercentScale ||
                (percent != 0 && serakki::random::below(random, neon::ChanceGroup::kPercentScale) < percent)) {
                for (const auto &effect : config.effects(require(roll.effects))) resolve_effect(effect);
            }
        }
    } else {
        throw Failure(WireErrorCode::invalid_runtime, "Selected Outcome group is invalid.");
    }
}

}
