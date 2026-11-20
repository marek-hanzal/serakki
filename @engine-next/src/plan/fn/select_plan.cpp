// long-file: 445 lines; one owner: plan selection, whose gates, draws and leaf preparation share one frame and one draw order.
#include "plan/fn/select_plan.hpp"

#include "condition/fn/evaluate_condition.hpp"
#include "failure/constant/failure_code.hpp"
#include "numeric/constant/safe_integer.hpp"

#include <algorithm>
#include <cmath>
#include <tuple>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        Failure context_failure(const char *reason) {
            FailureFields fields;
            fields.reason = reason;
            return ReferencedFailure{outcome_context, std::move(fields)};
        }

        Failure missing_counter(Identity item, Uid counter) {
            FailureFields fields;
            if (item != 0)
                fields.item_id = item;
            fields.counter_uid = counter;
            fields.reason = "missing-counter";
            return ReferencedFailure{counter_evaluation, std::move(fields)};
        }

        // Whether a cell lies at an Order distance from the origin, by Chebyshev distance.
        bool within(config::Distance distance, std::uint64_t d) {
            switch (distance) {
            case config::Distance::any:
                return true;
            case config::Distance::self:
                return d == 0;
            case config::Distance::close:
                return d == 1;
            case config::Distance::near_close:
                return d == 1 || d == 2;
            case config::Distance::near:
                return d == 2;
            case config::Distance::far:
                return d > 0;
            }
            std::unreachable();
        }

        std::uint64_t chebyshev(const Location &from, std::uint32_t x, std::uint32_t y) {
            const auto dx = x > from.position.x ? x - from.position.x : from.position.x - x;
            const auto dy = y > from.position.y ? y - from.position.y : from.position.y - y;
            return std::max<std::uint64_t>(dx, dy);
        }

        template <class Effect> class Selection {
          public:
            Selection(const OutcomeFrame &frame, Random &random)
                : frame_(frame), config_(frame.population.config()), random_(random) {
                plan_.origin = frame.origin.value_or(Location{});
            }

            std::expected<SelectedPlan, Failure> run(const auto &plan, std::optional<Uid> header, bool gated) {
                if (gated) {
                    const auto open = gate(header);
                    if (!open)
                        return std::unexpected{open.error()};
                    if (!*open)
                        return std::move(plan_);
                }
                if (auto failure = choose(plan))
                    return std::unexpected{std::move(*failure)};
                return std::move(plan_);
            }

          private:
            const OutcomeFrame &frame_;
            const Config &config_;
            Random &random_;
            SelectedPlan plan_;
            bool observed_ = false;

            std::expected<bool, Failure> gate(std::optional<Uid> available) const {
                if (available.value_or(0) == 0)
                    return true;
                const auto result = evaluate_condition(
                    *available, {frame_.population, frame_.self_world, frame_.context, frame_.self, frame_.subject,
                                 frame_.origin, frame_.author, false}
                );
                if (!result)
                    return std::unexpected{result.error()};
                return result->active;
            }

            static bool counters_only(const std::vector<Effect> &effects) {
                return !effects.empty() && std::ranges::all_of(effects, [](const auto &effect) {
                    const auto *counter = std::get_if<config::CounterOutcome>(&effect);
                    return counter && counter->available.value_or(0) == 0;
                });
            }

            // The plan's one choice, or a weighted pick among the eligible choices of a set.
            std::optional<Failure> choose(const auto &plan) {
                using Plan = std::remove_cvref_t<decltype(plan)>;
                if constexpr (requires { plan.sets; }) {
                    std::vector<const config::Choice<Effect> *> eligible;
                    for (const auto &choice : plan.sets) {
                        const auto open = gate(std::visit([](const auto &entry) { return entry.available; }, choice));
                        if (!open)
                            return open.error();
                        if (*open)
                            eligible.push_back(&choice);
                    }
                    if (eligible.empty())
                        return std::nullopt;
                    const auto *chosen = eligible.front();
                    if (eligible.size() > 1) {
                        const auto weight = [](const auto *choice) {
                            return static_cast<double>(std::visit([](const auto &entry) { return entry.weight; }, *choice));
                        };
                        double total = 0;
                        for (const auto *choice : eligible)
                            total += weight(choice);
                        const double ticket = random_.unit() * total;
                        double boundary = 0;
                        chosen = eligible.back();
                        for (const auto *choice : eligible) {
                            boundary += weight(choice);
                            if (ticket < boundary) {
                                chosen = choice;
                                break;
                            }
                        }
                    }
                    return std::visit([&](const auto &entry) { return body(entry); }, *chosen);
                } else {
                    if constexpr (requires { plan.outcome; })
                        plan_.packet = counters_only(plan.outcome);
                    static_cast<void>(sizeof(Plan));
                    return body(plan);
                }
            }

            std::optional<Failure> body(const auto &choice) {
                if constexpr (requires { choice.outcome; })
                    return group(choice.outcome);
                else
                    for (const auto &roll : choice.roll) {
                        const auto chance = roll.chance;
                        if (!std::isfinite(chance) || chance < 0 || chance > 1)
                            return BareFailure{invalid_runtime};
                        if (random_.chance(chance))
                            if (auto failure = group(roll.outcome))
                                return failure;
                    }
                return std::nullopt;
            }

            void observe() {
                if (observed_)
                    return;
                observed_ = true;
                if (frame_.self == no_row)
                    return;
                const auto core = frame_.self_world.item_core(frame_.self);
                if (core.id != frame_.subject)
                    return;
                plan_.origin_item = core.id;
                plan_.origin_row = frame_.self;
                plan_.origin_definition = core.definition;
            }

            std::optional<Failure> require_self() const {
                if (plan_.origin_item == 0)
                    return context_failure("missing-self");
                return std::nullopt;
            }

            std::optional<Failure> group(const std::vector<Effect> &effects) {
                if (effects.empty())
                    return std::nullopt;
                observe();
                for (const auto &effect : effects) {
                    const auto failure = std::visit(
                        [&](const auto &leaf) -> std::optional<Failure> {
                            using Leaf = std::remove_cvref_t<decltype(leaf)>;
                            if constexpr (std::is_same_v<Leaf, config::RemoveOutcome> ||
                                          std::is_same_v<Leaf, config::ReplaceOutcome> ||
                                          std::is_same_v<Leaf, config::CounterTransferOutcome>)
                                if (auto missing = require_self())
                                    return missing;
                            const auto open = gate(leaf.available);
                            if (!open)
                                return open.error();
                            if (!*open)
                                return std::nullopt;
                            return prepare(leaf);
                        },
                        effect
                    );
                    if (failure)
                        return failure;
                }
                return std::nullopt;
            }

            Uid self_uid() const {
                return config_.items()[plan_.origin_definition].uid;
            }

            std::optional<Failure> prepare(const config::CounterOutcome &leaf) {
                if (auto missing = require_self())
                    return missing;
                if (config_.counter(leaf.counter_uid) == absent_slot)
                    return missing_counter(plan_.origin_item, leaf.counter_uid);
                const auto delta = CounterValue::admit(leaf.delta);
                if (!delta)
                    return BareFailure{invalid_runtime};
                plan_.effects.emplace_back(
                    SelectedCounter{plan_.origin_item, plan_.origin_row, self_uid(), leaf.counter_uid, *delta}
                );
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::CounterTransferOutcome &leaf) {
                if (config_.counter(leaf.counter_uid) == absent_slot)
                    return missing_counter(0, leaf.counter_uid);
                plan_.effects.emplace_back(SelectedTransfer{plan_.origin_item, leaf.counter_uid});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::TimeOutcome &leaf) {
                const auto time = GameTime::admit(leaf.time);
                if (!time)
                    return BareFailure{invalid_runtime};
                plan_.effects.emplace_back(SelectedTime{*time});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::AtmosphereOutcome &leaf) {
                plan_.effects.emplace_back(SelectedAtmosphere{plan_.origin.space, leaf.atmosphere_uid, leaf.duration});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::PlaylistOutcome &leaf) {
                plan_.effects.emplace_back(SelectedPlaylist{leaf.playlist_uid});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::RemoveOutcome &) {
                plan_.effects.emplace_back(SelectedRemove{plan_.origin_item});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::ReplaceOutcome &leaf) {
                plan_.effects.emplace_back(SelectedReplace{plan_.origin_item, leaf.item_uid});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::MoveOutcome &leaf) {
                if (frame_.interaction_target != 0)
                    return BareFailure{invalid_runtime};
                if (auto missing = require_self())
                    return missing;
                plan_.effects.emplace_back(SelectedMove{plan_.origin_item, plan_.origin_definition, leaf.target});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::OrderOutcome &leaf) {
                const auto recipe = config_.recipe(leaf.production_uid);
                SelectedOrder order{recipe, std::holds_alternative<config::SelfTarget>(leaf.target), {}};
                std::uint32_t item = absent_slot;
                Uid item_uid = 0;
                if (order.self) {
                    if (auto missing = require_self())
                        return missing;
                    item = plan_.origin_definition;
                    item_uid = self_uid();
                    const auto cell = frame_.self_world.item_cell(plan_.origin_row);
                    const auto space = frame_.self_world.space(frame_.self_world.item_core(plan_.origin_row).space).id;
                    order.candidates.push_back({plan_.origin_item, plan_.origin_row, item, {space, {cell.x, cell.y}}});
                } else {
                    const auto &query = std::get<config::QueryTarget>(leaf.target);
                    item_uid = query.item_uid;
                    item = config_.item(query.item_uid);
                    const auto &population = frame_.population;
                    if (const auto room = population.space_row(plan_.origin.space); room != no_row) {
                        std::vector<std::uint32_t> board;
                        population.board(room, board);
                        for (const auto row : board) {
                            const auto core = population.item_core(row);
                            const auto cell = population.item_cell(row);
                            if (item != absent_slot && core.definition == item &&
                                within(query.distance, chebyshev(plan_.origin, cell.x, cell.y)))
                                order.candidates.push_back({core.id, row, core.definition,
                                                            {plan_.origin.space, {cell.x, cell.y}}});
                        }
                    }
                }
                if (item == absent_slot || recipe == absent_slot || config_.recipes()[recipe].owner != item) {
                    FailureFields fields;
                    fields.item_uid = item_uid;
                    fields.production_uid = leaf.production_uid;
                    return ReferencedFailure{order_reference, std::move(fields)};
                }
                std::ranges::sort(order.candidates, {}, [&](const OrderCandidate &candidate) {
                    const auto &position = candidate.location.position;
                    return std::tuple{chebyshev(plan_.origin, position.x, position.y), position.y, position.x,
                                      candidate.item};
                });
                plan_.effects.emplace_back(std::move(order));
                return std::nullopt;
            }

            std::expected<Destination, Failure> destination(const std::optional<config::DropDestination> &source) const {
                if (!source)
                    return Destination{};
                return std::visit(
                    [&](const auto &entry) -> std::expected<Destination, Failure> {
                        using Entry = std::remove_cvref_t<decltype(entry)>;
                        if constexpr (std::is_same_v<Entry, config::PreviousDestination>)
                            return Destination{Destination::Kind::previous, frame_.population.places().previous, 0, 0};
                        else if constexpr (std::is_same_v<Entry, config::ParentDestination>)
                            return Destination{Destination::Kind::parent, plan_.origin.space, 0, 0};
                        else if constexpr (std::is_same_v<Entry, config::SpaceDestination>)
                            return Destination{Destination::Kind::space, 0, 0, entry.space_uid};
                        else {
                            Identity owner = 0;
                            if (entry.owner == config::InventoryOwner::self) {
                                if (auto missing = require_self())
                                    return std::unexpected{std::move(*missing)};
                                owner = plan_.origin_item;
                            } else {
                                if (frame_.interaction_target == 0)
                                    return std::unexpected{context_failure("missing-interaction-target")};
                                owner = frame_.interaction_target;
                            }
                            return Destination{Destination::Kind::inventory, 0, owner, entry.space_uid,
                                               entry.owner == config::InventoryOwner::self};
                        }
                    },
                    *source
                );
            }

            std::optional<Failure> spawn(config::Placement placement, const std::optional<config::DropDestination> &target,
                                         Uid item_uid, const config::Quantity &quantity,
                                         std::optional<config::PositionTarget> position) {
                const auto resolved = destination(target);
                if (!resolved)
                    return resolved.error();
                if (quantity.min == 0 || quantity.min > quantity.max || quantity.max > safe_integer)
                    return BareFailure{invalid_runtime};
                plan_.effects.emplace_back(SelectedSpawn{item_uid, random_.integer(quantity.min, quantity.max),
                                                         placement, *resolved, position});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::ItemSpawnOutcome &leaf) {
                return spawn(leaf.placement, leaf.destination, leaf.item_uid, leaf.quantity, std::nullopt);
            }

            std::optional<Failure> prepare(const config::ItemPositionOutcome &leaf) {
                return spawn(leaf.placement, std::nullopt, leaf.item_uid, leaf.quantity, leaf.target);
            }

            std::optional<Failure> prepare(const config::ItemSelfOutcome &leaf) {
                const auto resolved = destination(leaf.destination);
                if (!resolved)
                    return resolved.error();
                if (auto missing = require_self())
                    return missing;
                plan_.effects.emplace_back(SelectedSelfDrop{plan_.origin_item, leaf.placement, *resolved});
                return std::nullopt;
            }

            std::optional<Failure> prepare(const config::SpaceOutcome &leaf) {
                return std::visit(
                    [&](const auto &entry) -> std::optional<Failure> {
                        using Entry = std::remove_cvref_t<decltype(entry)>;
                        if constexpr (std::is_same_v<Entry, config::PreviousDestination>) {
                            const auto instance = frame_.population.places().previous;
                            if (instance != 0)
                                plan_.effects.emplace_back(
                                    SelectedNavigation{SelectedNavigation::Kind::previous, instance, 0, 0}
                                );
                        } else if constexpr (std::is_same_v<Entry, config::SpaceDestination>)
                            plan_.effects.emplace_back(
                                SelectedNavigation{SelectedNavigation::Kind::space, 0, 0, entry.space_uid}
                            );
                        else {
                            if (auto missing = require_self())
                                return missing;
                            plan_.effects.emplace_back(SelectedNavigation{
                                SelectedNavigation::Kind::inventory, 0, plan_.origin_item, entry.space_uid
                            });
                        }
                        return std::nullopt;
                    },
                    leaf.space
                );
            }

            std::optional<Failure> prepare(const config::SpaceResetOutcome &leaf) {
                const auto target = leaf.target_space_uid.value_or(0);
                auto space = plan_.origin.space;
                if (target != 0)
                    space = frame_.context.root_space(target);
                plan_.effects.emplace_back(SelectedSpaceReset{space, leaf.space_uid, target});
                return std::nullopt;
            }
        };

        template <class Effect, class Plan>
        std::expected<SelectedPlan, Failure> select(const Plan &plan, std::optional<Uid> header, bool gated,
                                                    const OutcomeFrame &frame, Random &random) {
            return Selection<Effect>(frame, random).run(plan, header, gated);
        }
    } // namespace

    std::expected<SelectedPlan, Failure> select_interval(const config::Interval &interval, const OutcomeFrame &frame,
                                                         Random &random) {
        return std::visit(
            [&](const auto &plan) { return select<config::Outcome>(plan, plan.available, true, frame, random); },
            interval
        );
    }

    std::expected<SelectedPlan, Failure> select_line(const config::OutcomePlan &plan, const OutcomeFrame &frame,
                                                     Random &random) {
        return std::visit(
            [&](const auto &entry) { return select<config::Outcome>(entry, std::nullopt, false, frame, random); }, plan
        );
    }

    std::expected<SelectedPlan, Failure> select_branch(const config::Branch &branch, const OutcomeFrame &frame,
                                                       Random &random) {
        return std::visit(
            [&](const auto &plan) {
                return select<config::InteractionOutcome>(plan, std::nullopt, false, frame, random);
            },
            branch
        );
    }
} // namespace serakki::inline next
