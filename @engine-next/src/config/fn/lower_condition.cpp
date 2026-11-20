// long-file: 254 lines; one owner: Condition lowering, whose pre-order walk shares the probe order and stops at the first fault.
#include "config/fn/lower_condition.hpp"

#include "config/service/config.hpp"

#include <algorithm>

namespace serakki::inline next {
    namespace {
        Reach reach_of(config::ConditionDistance distance) {
            switch (distance) {
            case config::ConditionDistance::any:
                return Reach::board;
            case config::ConditionDistance::self:
                return Reach::self;
            case config::ConditionDistance::close:
                return Reach::adjacent;
            case config::ConditionDistance::near_close:
                return Reach::adjacent_or_two;
            case config::ConditionDistance::near:
                return Reach::two;
            case config::ConditionDistance::far:
                return Reach::away;
            case config::ConditionDistance::spaces:
                return Reach::world;
            }
            std::unreachable();
        }

        class Lowering {
          public:
            Lowering(const Config &config, ConditionProgram &program) : config_(config), program_(program) {
            }

            // Lowers one node under its parent's inversion; false once lowering stopped at a fault.
            bool node(const config::ConditionNode &source, bool inverted, RuleWitness witness) {
                return std::visit(
                    [&](const auto &entry) {
                        using Rule = std::remove_cvref_t<decltype(entry)>;
                        if constexpr (std::is_same_v<Rule, config::ConditionGroup>)
                            return group(entry, inverted);
                        else
                            return rule(entry, inverted != entry.negated, witness);
                    },
                    static_cast<const config::ConditionNode::variant_type &>(source)
                );
            }

          private:
            const Config &config_;
            ConditionProgram &program_;
            bool origin_ = false;

            bool stop(ConditionFault fault) {
                program_.probes.push_back({ConditionProbe::Kind::fault, fault.witness, 0});
                program_.fault = fault;
                return false;
            }

            bool group(const config::ConditionGroup &source, bool parent) {
                const bool inverted = parent != source.negated.value_or(false);
                if (source.children.empty())
                    return stop({ConditionFault::Kind::empty_ruleset, {source.uid, no_index}});
                const auto index = static_cast<std::uint32_t>(program_.nodes.size());
                ConditionNode group;
                group.kind = (source.logic == config::Logic::and_) != inverted ? ConditionNode::Kind::all
                                                                              : ConditionNode::Kind::any;
                program_.nodes.push_back(group);
                for (std::uint32_t child = 0; child < source.children.size(); ++child)
                    if (!node(source.children[child], inverted, {source.uid, child}))
                        return false;
                auto &lowered = program_.nodes[index];
                lowered.end = static_cast<std::uint32_t>(program_.nodes.size());
                for (auto position = lowered.end; position-- > index + 1;)
                    if (program_.nodes[position].hint) {
                        lowered.last_hint = position;
                        break;
                    }
                return true;
            }

            // A compiled selector, or the fault of a dangling definition reference.
            std::optional<ConditionFault> select(const auto &source, RuleWitness witness, Selector &selector) const {
                return std::visit(
                    [&](const auto &entry) -> std::optional<ConditionFault> {
                        using Entry = std::remove_cvref_t<decltype(entry)>;
                        if constexpr (std::is_same_v<Entry, config::ItemSelector>) {
                            selector = {Selector::Kind::item, config_.item(entry.item_uid)};
                            if (selector.slot == absent_slot)
                                return ConditionFault{ConditionFault::Kind::missing_item, witness, entry.item_uid};
                        } else if constexpr (std::is_same_v<Entry, config::GroupSelector>) {
                            selector = {Selector::Kind::group, config_.group(entry.group_uid)};
                            if (selector.slot == absent_slot)
                                return ConditionFault{ConditionFault::Kind::missing_group, witness, entry.group_uid};
                        } else
                            selector = {};
                        return std::nullopt;
                    },
                    source
                );
            }

            std::optional<ConditionFault> operands(const config::HasCounterRule &source, ConditionNode &rule) {
                rule.kind = ConditionNode::Kind::has_counter;
                rule.counter_uid = source.counter_uid;
                return std::nullopt;
            }

            std::optional<ConditionFault> operands(const config::CounterRule &source, ConditionNode &rule) {
                rule.kind = ConditionNode::Kind::counter;
                rule.counter_uid = source.counter_uid;
                rule.minimum_inclusive = source.min_inclusive;
                rule.maximum_inclusive = source.max_inclusive;
                for (const auto &[bound, units, present] :
                     {std::tuple{source.min, &rule.minimum, &rule.has_minimum},
                      std::tuple{source.max, &rule.maximum, &rule.has_maximum}})
                    if (bound) {
                        const auto admitted = CounterValue::admit(*bound);
                        if (!admitted)
                            return ConditionFault{ConditionFault::Kind::invalid_data, rule.witness};
                        *units = admitted->units;
                        *present = true;
                    }
                return std::nullopt;
            }

            std::optional<ConditionFault> operands(const config::TimeRule &source, ConditionNode &rule) {
                rule.kind = ConditionNode::Kind::time;
                const auto minimum = GameTime::admit(source.min), maximum = GameTime::admit(source.max);
                if (!minimum || !maximum)
                    return ConditionFault{ConditionFault::Kind::invalid_data, rule.witness};
                rule.time_minimum = minimum->units;
                rule.time_maximum = maximum->units;
                return std::nullopt;
            }

            std::optional<ConditionFault> operands(const config::RangeRule &source, ConditionNode &rule) {
                rule.kind = ConditionNode::Kind::range;
                rule.reach = reach_of(source.query.distance);
                rule.has_count_minimum = source.min.has_value();
                rule.has_count_maximum = source.max.has_value();
                rule.count_minimum = source.min.value_or(0);
                rule.count_maximum = source.max.value_or(0);
                return select(source.query.selector, rule.witness, rule.selector);
            }

            // Every authored cell is checked for faults; the last cell of an offset decides it.
            std::optional<ConditionFault> operands(const config::PatternRule &source, ConditionNode &rule) {
                rule.kind = ConditionNode::Kind::pattern;
                if (std::ranges::any_of(source.cells, [](const auto &cell) {
                        return cell.dx < -1 || cell.dx > 1 || cell.dy < -1 || cell.dy > 1;
                    }))
                    return ConditionFault{ConditionFault::Kind::invalid_data, rule.witness};
                rule.cells_first = static_cast<std::uint32_t>(program_.cells.size());
                for (const auto &cell : source.cells) {
                    PatternCell lowered{cell.dx, cell.dy, std::holds_alternative<config::EmptyCell>(cell.expect), {}};
                    if (!lowered.empty) {
                        const auto fault = std::visit(
                            [&](const auto &expect) -> std::optional<ConditionFault> {
                                using Expect = std::remove_cvref_t<decltype(expect)>;
                                if constexpr (std::is_same_v<Expect, config::EmptyCell>)
                                    return std::nullopt;
                                else
                                    return select(std::variant<Expect>{expect}, rule.witness, lowered.selector);
                            },
                            cell.expect
                        );
                        if (fault)
                            return fault;
                    }
                    const auto cells = std::span(program_.cells).subspan(rule.cells_first);
                    const auto same = std::ranges::find_if(cells, [&](const auto &other) {
                        return other.dx == cell.dx && other.dy == cell.dy;
                    });
                    if (same != cells.end())
                        *same = lowered;
                    else
                        program_.cells.push_back(lowered);
                }
                rule.cells_count = static_cast<std::uint32_t>(program_.cells.size()) - rule.cells_first;
                return std::nullopt;
            }

            std::optional<ConditionFault> operands(const config::InSpaceRule &source, ConditionNode &rule) {
                rule.kind = ConditionNode::Kind::in_space;
                rule.space_uid = source.space_uid;
                if (config_.space(source.space_uid) == absent_slot)
                    return ConditionFault{ConditionFault::Kind::missing_space, rule.witness, source.space_uid};
                return std::nullopt;
            }

            std::optional<ConditionFault> operands(const config::AtmospherePhaseRule &source, ConditionNode &rule) {
                rule.kind = ConditionNode::Kind::atmosphere_phase;
                rule.atmosphere_uid = source.atmosphere_uid;
                const auto *named = std::get_if<config::NamedSpace>(&source.space);
                rule.named_space = named != nullptr;
                rule.space_uid = named ? named->space_uid : 0;
                ConditionFault fault{ConditionFault::Kind::missing_space, rule.witness, rule.space_uid, rule.space_uid,
                                     source.atmosphere_uid, source.phase_uid.value_or(0)};
                if (named && config_.space(named->space_uid) == absent_slot)
                    return fault;
                rule.atmosphere = config_.atmosphere(source.atmosphere_uid);
                if (rule.atmosphere == absent_slot) {
                    fault.kind = ConditionFault::Kind::missing_atmosphere;
                    return fault;
                }
                if (source.phase_uid) {
                    const auto &phases = config_.atmospheres()[rule.atmosphere].phases;
                    const auto phase = std::ranges::find(phases, *source.phase_uid, &PhaseDefinition::uid);
                    if (phase == phases.end()) {
                        fault.kind = ConditionFault::Kind::missing_atmosphere_phase;
                        return fault;
                    }
                    rule.phase = static_cast<std::uint32_t>(phase - phases.begin());
                }
                return std::nullopt;
            }

            template <class Rule> bool rule(const Rule &source, bool inverted, RuleWitness witness) {
                ConditionNode rule;
                rule.inverted = inverted;
                rule.hint = source.has_hint;
                rule.witness = witness;
                if (const auto fault = operands(source, rule))
                    return stop(*fault);
                const bool spatial = rule.kind == ConditionNode::Kind::range ||
                                     rule.kind == ConditionNode::Kind::pattern ||
                                     rule.kind == ConditionNode::Kind::in_space ||
                                     (rule.kind == ConditionNode::Kind::atmosphere_phase && !rule.named_space);
                if (spatial && !origin_) {
                    origin_ = true;
                    program_.probes.push_back({ConditionProbe::Kind::origin, witness, 0});
                }
                const auto index = static_cast<std::uint32_t>(program_.nodes.size());
                if (rule.kind == ConditionNode::Kind::has_counter || rule.kind == ConditionNode::Kind::counter)
                    program_.probes.push_back({ConditionProbe::Kind::counter, witness, rule.counter_uid});
                if (rule.kind == ConditionNode::Kind::counter)
                    program_.prerequisites.push_back(index);
                rule.end = index + 1;
                program_.nodes.push_back(rule);
                return true;
            }
        };
    } // namespace

    ConditionProgram lower_condition(const config::Condition &condition, std::uint32_t owner, const Config &config) {
        ConditionProgram program;
        program.uid = condition.uid;
        program.owner = owner;
        Lowering lowering(config, program);
        static_cast<void>(lowering.node(condition.root, false, {0, 0}));
        return program;
    }
} // namespace serakki::inline next
