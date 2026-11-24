// long-file: 297 lines; plans one Outcome in draw order against the same pinned context.
#include "outcome-plan/fn/select.hpp"

#include "board-location/schema/location.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "move/schema/selection.hpp"
#include "outcome-plan/fn/candidates.hpp"
#include "outcome-plan/fn/destination.hpp"
#include "outcome-plan/fn/require.hpp"
#include "outcome-plan/schema/atmosphere.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome-plan/schema/destination.hpp"
#include "outcome-plan/schema/navigation.hpp"
#include "outcome-plan/schema/order.hpp"
#include "outcome-plan/schema/order_candidate.hpp"
#include "outcome-plan/schema/placement.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome-plan/schema/playlist.hpp"
#include "outcome-plan/schema/remove.hpp"
#include "outcome-plan/schema/replace.hpp"
#include "outcome-plan/schema/reset.hpp"
#include "outcome-plan/schema/scratch.hpp"
#include "outcome-plan/schema/time.hpp"
#include "outcome-plan/schema/transfer.hpp"
#include "outcome/schema/catalog.hpp"
#include "outcome/schema/choice.hpp"
#include "outcome/schema/effect.hpp"
#include "outcome/schema/form.hpp"
#include "outcome/schema/program.hpp"
#include "outcome/schema/roll.hpp"
#include "outcome/schema/spawn_target.hpp"
#include "random/fn/below.hpp"
#include "random/fn/integer.hpp"
#include "recipe/schema/catalog.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "undo/schema/pin.hpp"

#include <algorithm>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki::outcome {
    struct Atmosphere;
    struct Counter;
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
} // namespace serakki::outcome

namespace serakki::outcome::plan {

    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;
    using BoardLocation = serakki::board::location::Location;
    using serakki::identity::Identity;
    using serakki::undo::Pin;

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

        const auto available = [&](definition::Index gate) -> bool {
            return gate == definition::kNoIndex ||
                   serakki::condition::evaluate(gate, condition, condition_scratch).active;
        };

        /*
         * Construct picks the selection mode. Evaluate live branch gates in
         * authored order and spend a draw only when multiple choices pass.
         */
        const auto choices =
            std::span<const outcome::Choice>(catalog.choices).subspan(program.choices.begin, program.choices.count);
        const outcome::Choice *chosen = nullptr;
        switch (program.selection) {
        case outcome::Program::Selection::single:
            chosen = &choices.front();
            break;
        case outcome::Program::Selection::precomputed: {
            const auto weights =
                std::span<const std::uint64_t>(catalog.weights).subspan(program.weights_begin, choices.size());
            const auto ticket = serakki::random::below(random, weights.back());
            const auto boundary = std::ranges::upper_bound(weights, ticket);
            chosen = &choices[boundary - weights.begin()];
            break;
        }
        case outcome::Program::Selection::gated: {
            auto &alternatives = scratch.alternatives;
            alternatives.clear();
            std::uint64_t additional_weight = 0;
            for (const auto &choice : choices) {
                if (!available(choice.available_idx)) {
                    continue;
                }
                if (chosen == nullptr) {
                    chosen = &choice;
                } else {
                    additional_weight += choice.weight;
                    alternatives.push_back(&choice);
                }
            }
            if (chosen == nullptr) {
                return;
            }
            if (additional_weight == 0) {
                break;
            }

            std::uint64_t boundary = chosen->weight;
            const auto ticket = serakki::random::below(random, boundary + additional_weight);
            for (const auto *choice : alternatives) {
                if (ticket < boundary) {
                    break;
                }
                chosen = choice;
                boundary += choice->weight;
            }
            break;
        }
        }
        const auto resolve_effect = [&](const outcome::Effect &instruction) {
            if (!available(instruction.available_idx)) {
                return;
            }
            std::visit(
                [&](const auto &operation) {
                    using Operation = std::decay_t<decltype(operation)>;
                    if constexpr (std::is_same_v<Operation, outcome::Counter>) {
                        require_self(self_id);
                        plan.effects.emplace_back(Counter{self_id, self_def.uid, operation.counter, operation.delta});
                    } else if constexpr (std::is_same_v<Operation, outcome::Transfer>) {
                        require_self(self_id);
                        plan.effects.emplace_back(Transfer{self_id, operation.counter});
                    } else if constexpr (std::is_same_v<Operation, outcome::Time>) {
                        plan.effects.emplace_back(Time{operation.time});
                    } else if constexpr (std::is_same_v<Operation, outcome::Atmosphere>) {
                        const auto &origin = require_origin(condition.origin);
                        plan.effects.emplace_back(
                            Atmosphere{origin.space, operation.atmosphere_idx, operation.duration_ms}
                        );
                    } else if constexpr (std::is_same_v<Operation, outcome::Playlist>) {
                        plan.effects.emplace_back(Playlist{operation.playlist_uid});
                    } else if constexpr (std::is_same_v<Operation, outcome::Remove>) {
                        require_self(self_id);
                        plan.effects.emplace_back(Remove{self_id});
                    } else if constexpr (std::is_same_v<Operation, outcome::Replace>) {
                        require_self(self_id);
                        plan.effects.emplace_back(Replace{self_id, operation.item});
                    } else if constexpr (std::is_same_v<Operation, outcome::Navigation>) {
                        plan.effects.emplace_back(Navigation{destination(operation.destination, context, self_id)});
                    } else if constexpr (std::is_same_v<Operation, outcome::Reset>) {
                        const auto &target = operation.target_space;
                        if (target.uid != 0) {
                            plan.effects.emplace_back(Reset{operation.space, 0, target});
                        } else {
                            const auto &origin = require_origin(condition.origin);
                            plan.effects.emplace_back(Reset{operation.space, origin.space, {}});
                        }
                    } else if constexpr (std::is_same_v<Operation, outcome::Move>) {
                        require_self(self_id);
                        plan.effects.emplace_back(serakki::move::Selection{self_id, self_def, operation.target});
                    } else if constexpr (std::is_same_v<Operation, outcome::Order>) {
                        const auto &recipe = config.recipes.entries[operation.recipe_idx];
                        Order order{.recipe_idx = operation.recipe_idx};
                        if (!operation.reach) {
                            require_self(self_id);
                            order.is_self = true;
                            order.self_id = self_id;
                            /* A contact can run this branch on a different Item definition. */
                            if (recipe.owner_item != self_def.index) {
                                throw error::make(
                                    WireErrorCode::order_reference,
                                    {{FailureField::item_uid, self_def.uid},
                                     {FailureField::production_uid, recipe.uid}},
                                    "Order recipe is missing on Self."
                                );
                            }
                        } else {
                            const auto &origin = require_origin(condition.origin);
                            order.candidate_begin = static_cast<std::uint32_t>(plan.order_candidates.size());
                            Pin population_pin(session, condition.population_mark);
                            candidates(session, origin, recipe.owner_item, *operation.reach, plan.order_candidates);
                            order.candidate_count =
                                static_cast<std::uint32_t>(plan.order_candidates.size()) - order.candidate_begin;
                        }
                        plan.effects.emplace_back(order);
                    } else if constexpr (std::is_same_v<Operation, outcome::Placement>) {
                        Placement placement{};
                        placement.is_self = operation.is_self;
                        placement.placement = operation.placement;
                        if (operation.is_self) {
                            require_self(self_id);
                            placement.self_id = self_id;
                            placement.quantity = 1;
                        } else {
                            placement.item = operation.item;
                            const auto range = operation.quantity;
                            placement.quantity = range.minimum == range.maximum
                                                     ? range.minimum
                                                     : serakki::random::integer(random, range.minimum, range.maximum);
                        }
                        if (operation.destination) {
                            placement.dest = destination(*operation.destination, context, self_id);
                        }
                        placement.target = operation.target;
                        placement.origin_item = self_id;
                        placement.anchor = context.placement_anchor;
                        plan.effects.emplace_back(std::move(placement));
                    }
                },
                instruction.operation
            );
        };

        const auto entries = chosen->entries;
        if (chosen->form == outcome::Form::sequence) {
            const auto effects =
                std::span<const outcome::Effect>(catalog.effects).subspan(entries.begin, entries.count);
            for (const auto &effect : effects) {
                resolve_effect(effect);
            }
        } else {
            const auto rolls = std::span<const outcome::Roll>(catalog.rolls).subspan(entries.begin, entries.count);
            for (const auto &roll : rolls) {
                const auto percent = roll.chance;
                if (percent == outcome::Roll::kPercentScale ||
                    (percent != 0 && serakki::random::below(random, outcome::Roll::kPercentScale) < percent)) {
                    const auto range = roll.effects;
                    const auto effects =
                        std::span<const outcome::Effect>(catalog.effects).subspan(range.begin, range.count);
                    for (const auto &effect : effects) {
                        resolve_effect(effect);
                    }
                }
            }
        }
    }

} // namespace serakki::outcome::plan
