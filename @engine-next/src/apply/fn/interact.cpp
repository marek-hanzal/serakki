#include "apply/fn/interact.hpp"

#include "apply/fn/apply_plan.hpp"
#include "condition/fn/evaluate_condition.hpp"
#include "plan/fn/select_plan.hpp"

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        // A header without a UID or with a zero selector UID was deferred at compilation.
        bool faulty(const config::Interaction &rule) {
            return rule.uid == 0 || std::visit(
                                        [](const auto &entry) {
                                            using Entry = std::remove_cvref_t<decltype(entry)>;
                                            if constexpr (std::is_same_v<Entry, config::ItemSelector>)
                                                return entry.item_uid == 0;
                                            else if constexpr (std::is_same_v<Entry, config::GroupSelector>)
                                                return entry.group_uid == 0;
                                            else
                                                return false;
                                        },
                                        rule.selector
                                    );
        }

        Failure interaction_failure(Uid rule, bool receiver, std::variant<SubjectChanged, AvailabilityUnmet> detail) {
            return InteractionFailure{interaction_unavailable, rule,
                                      receiver ? InteractionBranchSide::target : InteractionBranchSide::dragged,
                                      std::move(detail)};
        }

        Location location_of(const WorldRead &read, std::uint32_t row) {
            const auto cell = read.item_cell(row);
            return {read.space(read.item_core(row).space).id, {cell.x, cell.y}};
        }

        struct Prepared {
            bool receiver = false;
            Identity subject = 0;
            std::uint32_t definition = 0;
            OutcomeFrame frame;
            SelectedPlan plan;
        };
    } // namespace

    std::expected<std::optional<ContactRule>, Failure> select_rule(const Config &config, std::uint32_t dragged,
                                                                  std::uint32_t receiver) {
        for (const auto &[owner, side, other] : {std::tuple{dragged, config::InteractionSide::apply, receiver},
                                                 std::tuple{receiver, config::InteractionSide::receive, dragged}})
            for (const auto &rule : config.items()[owner].source->interactions ? *config.items()[owner].source->interactions
                                                                             : std::span<const config::Interaction>{}) {
                if (faulty(rule))
                    return std::unexpected{Failure{BareFailure{invalid_runtime}}};
                if (rule.on == side && config.matches(rule.selector, other))
                    return ContactRule{&rule, owner};
            }
        return std::nullopt;
    }

    Applied interact(ApplyContext &context, const WorldRead &population, const WorldRead &subjects, Identity source,
                     Identity target, const ContactRule &rule) {
        auto &world = context.world;
        for (const auto participant : {source, target}) {
            const auto live = world.read().item_row(participant);
            const auto hold = live != no_row ? world.read().item_hold(live)
                                             : subjects.item_hold(subjects.item_row(participant));
            if (hold != 0)
                return refused(refusal::held(participant));
        }
        const auto context_mark = context.journal.open();
        const Snapshot setting_snapshot(context.journal, context_mark);
        const auto setting = world.read(setting_snapshot);
        const auto &interaction = *rule.interaction;
        const bool receive = interaction.on == config::InteractionSide::receive;
        const auto target_row = subjects.item_row(target);
        const auto anchor = location_of(subjects, target_row);
        std::vector<Prepared> prepared;
        const auto prepare = [&](const std::optional<config::Branch> &branch, bool receiver) -> std::optional<Failure> {
            if (!branch)
                return std::nullopt;
            const auto subject = receiver ? target : source;
            const auto row = subjects.item_row(subject);
            const auto definition = subjects.item_core(row).definition;
            OutcomeFrame frame{population, subjects, setting, row, subject, location_of(subjects, row), anchor, target,
                               rule.owner};
            if (const auto available = std::visit([](const auto &entry) { return entry.available; }, *branch);
                available.value_or(0) != 0) {
                const auto result = evaluate_condition(*available, {population, subjects, setting, row, subject,
                                                                    frame.origin, rule.owner, true});
                if (!result)
                    return result.error();
                if (!result->active) {
                    ConditionWitness witness{false, result->has_hint, result->condition_uid, {}, {}};
                    if (result->witness.group_uid != 0)
                        witness.rule_set_uid = result->witness.group_uid;
                    if (result->witness.rule_index != no_index)
                        witness.rule_index = result->witness.rule_index;
                    return interaction_failure(interaction.uid, receiver, AvailabilityUnmet{witness});
                }
            }
            auto plan = select_branch(*branch, frame, context.random);
            if (!plan)
                return plan.error();
            prepared.push_back({receiver, subject, definition, frame, std::move(*plan)});
            return std::nullopt;
        };
        const auto finish = [&](Applied result) {
            context.journal.close(context_mark);
            return result;
        };
        // A gate refusal is expected; a thrown failure from a gate or a selection is a fault.
        for (const bool receiver : {receive, !receive}) {
            const auto &branch = receiver ? interaction.receiver : interaction.dragged;
            if (auto failure = prepare(branch, receiver)) {
                const bool refusal = std::holds_alternative<InteractionFailure>(*failure);
                return finish(refusal ? refused(std::move(*failure)) : Applied{std::unexpected{std::move(*failure)}});
            }
        }
        const auto receipts = context.receipts.mark();
        const auto savepoint = context.journal.open();
        const auto rollback = [&](Applied result) {
            context.receipts.truncate(receipts);
            context.journal.rollback(savepoint);
            return finish(std::move(result));
        };
        // The rule owner: the source of an apply rule, the target of a receive rule.
        const auto owner_id = receive ? target : source;
        if (const auto owner = world.read().item_row(owner_id); owner != no_row)
            world.revise_item(owner, context.issuer.issue());
        for (const auto &branch : prepared) {
            const auto live = world.read().item_row(branch.subject);
            if (live == no_row || world.read().item_core(live).definition != branch.definition)
                return rollback(refused(interaction_failure(interaction.uid, branch.receiver, SubjectChanged{branch.subject})));
            auto applied = apply_plan(context, branch.plan, branch.frame);
            if (!applied || *applied)
                return rollback(std::move(applied));
        }
        context.journal.close(savepoint);
        return finish(done());
    }
} // namespace serakki::inline next
