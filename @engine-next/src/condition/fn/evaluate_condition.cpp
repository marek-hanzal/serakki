// long-file: 328 lines; one owner: Condition evaluation, whose probes, rules and witness selection share one precedence.
#include "condition/fn/evaluate_condition.hpp"

#include "failure/constant/failure_code.hpp"

#include <algorithm>
#include <bit>
#include <utility>

namespace serakki::inline next {
    namespace {
        using namespace failure_code;

        struct Details {
            Uid group = 0, space = 0, counter = 0, atmosphere = 0, phase = 0;
        };

        class Evaluation {
          public:
            Evaluation(const ConditionProgram &program, const ConditionFacts &facts)
                : program_(program), facts_(facts), population_(facts.population), self_world_(facts.self_world),
                  context_(facts.context), config_(facts.population.config()),
                  self_(facts.self) {
            }

            std::expected<ConditionResult, Failure> run() {
                for (const auto &probe : program_.probes)
                    if (auto failure = admit(probe))
                        return std::unexpected{std::move(*failure)};
                std::uint32_t missing = no_index;
                for (const auto index : program_.prerequisites)
                    if (!self_world_.counter(self_, program_.nodes[index].counter_uid)) {
                        if (missing == no_index || (facts_.explain && !program_.nodes[missing].hint &&
                                                    program_.nodes[index].hint))
                            missing = index;
                        if (!facts_.explain)
                            break;
                    }
                if (missing != no_index)
                    return result(false, missing);
                const auto [active, witness] = evaluate(0);
                return result(active, witness);
            }

            Failure reject(const char *reason, RuleWitness witness = {}, Details details = {}) const {
                FailureFields fields;
                fields.definitions_uid = config_.items()[facts_.author].uid;
                fields.condition_uid = program_.uid;
                if (witness.group_uid != 0)
                    fields.rule_set_uid = witness.group_uid;
                if (witness.rule_index != no_index)
                    fields.rule_index = witness.rule_index;
                fields.reason = reason;
                for (const auto &[value, field] : {std::pair{details.group, &fields.group_uid},
                                                   std::pair{details.space, &fields.space_uid},
                                                   std::pair{details.counter, &fields.counter_uid},
                                                   std::pair{details.atmosphere, &fields.atmosphere_uid},
                                                   std::pair{details.phase, &fields.phase_uid}})
                    if (value != 0)
                        *field = value;
                return ReferencedFailure{condition_evaluation, std::move(fields)};
            }

          private:
            const ConditionProgram &program_;
            const ConditionFacts &facts_;
            WorldRead population_, self_world_, context_;
            const Config &config_;
            std::uint32_t self_;

            std::expected<ConditionResult, Failure> result(bool active, std::uint32_t witness) const {
                const auto &rule = program_.nodes[witness];
                return ConditionResult{active, program_.uid, rule.witness, !active && facts_.explain && rule.hint};
            }

            std::optional<Failure> admit(const ConditionProbe &probe) {
                switch (probe.kind) {
                case ConditionProbe::Kind::fault:
                    return fault();
                case ConditionProbe::Kind::origin: {
                    if (!facts_.origin)
                        return reject("missing-origin", probe.witness);
                    const auto room = context_.space_row(facts_.origin->space);
                    if (room == no_row) {
                        FailureFields fields;
                        if (facts_.origin->space != 0)
                            fields.space = facts_.origin->space;
                        return ReferencedFailure{space_not_found, std::move(fields)};
                    }
                    if (!geometry(context_, room).enabled_cell(facts_.origin->position.x, facts_.origin->position.y))
                        return reject("invalid-origin", probe.witness);
                    return std::nullopt;
                }
                case ConditionProbe::Kind::counter:
                    if (self_ == no_row && facts_.subject != 0) {
                        self_ = population_.item_row(facts_.subject);
                        if (self_ != no_row)
                            self_world_ = population_;
                        else if ((self_ = context_.item_row(facts_.subject)) != no_row)
                            self_world_ = context_;
                    }
                    if (self_ == no_row)
                        return reject("missing-subject", probe.witness, {.counter = probe.counter_uid});
                    if (config_.counter(probe.counter_uid) == absent_slot)
                        return reject("missing-counter", probe.witness, {.counter = probe.counter_uid});
                    return std::nullopt;
                }
                std::unreachable();
            }

            Failure fault() const {
                const auto &fault = program_.fault;
                Details details{0, fault.space_uid, 0, fault.atmosphere_uid, fault.phase_uid};
                switch (fault.kind) {
                case ConditionFault::Kind::invalid_data:
                    return BareFailure{invalid_runtime};
                case ConditionFault::Kind::empty_ruleset:
                    return reject("empty-ruleset", fault.witness);
                case ConditionFault::Kind::missing_item: {
                    FailureFields fields;
                    fields.item_uid = fault.reference;
                    return ReferencedFailure{item_not_found, std::move(fields)};
                }
                case ConditionFault::Kind::missing_group:
                    details.group = fault.reference;
                    return reject("missing-group", fault.witness, details);
                case ConditionFault::Kind::missing_space:
                    details.space = fault.reference;
                    return reject("missing-space", fault.witness, details);
                case ConditionFault::Kind::missing_atmosphere:
                    return reject("missing-atmosphere", fault.witness, details);
                case ConditionFault::Kind::missing_atmosphere_phase:
                    return reject("missing-atmosphere-phase", fault.witness, details);
                }
                std::unreachable();
            }

            const SpaceDefinition &geometry(const WorldRead &read, std::uint32_t room) const {
                return config_.spaces()[config_.space(read.space(room).active)];
            }

            // The occupant of an origin-relative cell, `no_row` off the Board or on a masked cell.
            std::uint32_t occupant(std::uint32_t room, const SpaceDefinition &space, std::int64_t x, std::int64_t y) const {
                if (x < 0 || y < 0 || !space.enabled_cell(static_cast<std::uint64_t>(x), static_cast<std::uint64_t>(y)))
                    return no_row;
                return population_.occupant(room, static_cast<std::uint32_t>(x), static_cast<std::uint32_t>(y));
            }

            bool selects(const Selector &selector, std::uint32_t item) const {
                return item != no_row && config_.selects(selector, population_.item_core(item).definition);
            }

            std::uint64_t count(const ConditionNode &rule) const {
                const auto &selector = rule.selector;
                if (rule.reach == Reach::world) {
                    switch (selector.kind) {
                    case Selector::Kind::any:
                        return population_.item_count();
                    case Selector::Kind::item:
                        return population_.definition_population(selector.slot);
                    case Selector::Kind::group:
                        return population_.group_population(selector.slot);
                    }
                }
                const auto &origin = *facts_.origin;
                // The population may predate the origin's Space: then nothing is near it.
                const auto room = population_.space_row(origin.space);
                if (room == no_row)
                    return 0;
                const auto x = origin.position.x, y = origin.position.y;
                const bool centre = selects(selector, population_.occupant(room, x, y));
                if (rule.reach == Reach::self)
                    return centre ? 1 : 0;
                if (rule.reach == Reach::board || rule.reach == Reach::away) {
                    const auto scan = [&] {
                        std::uint64_t total = 0;
                        for (std::uint32_t line = 0; line < 64; ++line)
                            for (auto bits = population_.occupied_line(room, line); bits != 0; bits &= bits - 1)
                                total += selects(selector, population_.occupant(room, std::countr_zero(bits), line)) ? 1 : 0;
                        return total;
                    };
                    std::uint64_t total = 0;
                    // A settled Board holds every member in its own grid cell, so its
                    // populations count what a scan of its occupants would.
                    if (population_.settled(room)) {
                        total = selector.kind == Selector::Kind::any    ? population_.member_count(room)
                                : selector.kind == Selector::Kind::item ? population_.member_population(room, selector.slot)
                                                                        : population_.member_group_population(room, selector.slot);
                        SK_ASSERT(total == scan());
                    } else
                        total = scan();
                    return rule.reach == Reach::away && centre ? total - 1 : total;
                }
                const std::uint32_t inner = rule.reach == Reach::two ? 2 : 1, outer = rule.reach == Reach::adjacent ? 1 : 2;
                std::uint64_t total = 0;
                for (auto line = std::max<std::int64_t>(0, std::int64_t{y} - outer);
                     line <= std::min<std::int64_t>(63, std::int64_t{y} + outer); ++line)
                    for (auto column = std::max<std::int64_t>(0, std::int64_t{x} - outer);
                         column <= std::min<std::int64_t>(63, std::int64_t{x} + outer); ++column) {
                        const auto distance = std::max(std::abs(column - x), std::abs(line - y));
                        if (distance >= inner &&
                            selects(selector, population_.occupant(room, static_cast<std::uint32_t>(column),
                                                              static_cast<std::uint32_t>(line))))
                            ++total;
                    }
                return total;
            }

            bool primitive(const ConditionNode &rule) const {
                switch (rule.kind) {
                case ConditionNode::Kind::has_counter:
                    return self_world_.counter(self_, rule.counter_uid).has_value();
                case ConditionNode::Kind::counter: {
                    const auto value = self_world_.counter(self_, rule.counter_uid)->value.units;
                    return (!rule.has_minimum || (rule.minimum_inclusive ? value >= rule.minimum : value > rule.minimum)) &&
                           (!rule.has_maximum || (rule.maximum_inclusive ? value <= rule.maximum : value < rule.maximum));
                }
                case ConditionNode::Kind::time: {
                    const auto now = population_.clock().time.units;
                    return rule.time_minimum <= rule.time_maximum
                               ? rule.time_minimum <= now && now <= rule.time_maximum
                               : now >= rule.time_minimum || now <= rule.time_maximum;
                }
                case ConditionNode::Kind::pattern: {
                    if (rule.cells_count == 0)
                        return false;
                    const auto &origin = *facts_.origin;
                    const auto room = population_.space_row(origin.space);
                    if (room == no_row)
                        return std::ranges::all_of(std::span(program_.cells).subspan(rule.cells_first, rule.cells_count),
                                                   &PatternCell::empty);
                    const auto &space = geometry(population_, room);
                    for (const auto &cell : std::span(program_.cells).subspan(rule.cells_first, rule.cells_count)) {
                        const auto item = occupant(room, space, std::int64_t{origin.position.x} + cell.dx,
                                                   std::int64_t{origin.position.y} + cell.dy);
                        if (cell.empty ? item != no_row : !selects(cell.selector, item))
                            return false;
                    }
                    return true;
                }
                case ConditionNode::Kind::range: {
                    if (!rule.has_count_maximum && (!rule.has_count_minimum || rule.count_minimum == 0))
                        return true;
                    const auto total = count(rule);
                    return (!rule.has_count_minimum || total >= rule.count_minimum) &&
                           (!rule.has_count_maximum || total <= rule.count_maximum);
                }
                case ConditionNode::Kind::in_space:
                    return context_.space(context_.space_row(facts_.origin->space)).active == rule.space_uid;
                case ConditionNode::Kind::atmosphere_phase:
                    return phase(rule);
                case ConditionNode::Kind::all:
                case ConditionNode::Kind::any:
                    break;
                }
                std::unreachable();
            }

            bool phase(const ConditionNode &rule) const {
                const auto room = rule.named_space ? context_.space_row(context_.root_space(rule.space_uid))
                                                   : context_.space_row(facts_.origin->space);
                if (room == no_row)
                    return false;
                const auto override = context_.atmosphere(room);
                const auto atmosphere =
                    override.atmosphere != 0 ? override.atmosphere : geometry(context_, room).atmosphere_uid;
                if (atmosphere != rule.atmosphere_uid)
                    return false;
                if (rule.phase == no_index)
                    return true;
                const auto &phases = config_.atmospheres()[rule.atmosphere].phases;
                if (phases.empty())
                    return false;
                const auto now = population_.clock().time.units;
                auto active = static_cast<std::uint32_t>(phases.size() - 1);
                for (auto index = static_cast<std::uint32_t>(phases.size()); index-- > 0;)
                    if (phases[index].time.units <= now) {
                        active = index;
                        break;
                    }
                return active == rule.phase;
            }

            // A subtree's value and the rule that witnesses it, on the normalized tree.
            std::pair<bool, std::uint32_t> evaluate(std::uint32_t index) const {
                const auto &node = program_.nodes[index];
                if (node.kind != ConditionNode::Kind::all && node.kind != ConditionNode::Kind::any)
                    return {primitive(node) != node.inverted, index};
                const bool all = node.kind == ConditionNode::Kind::all;
                std::uint32_t first = no_index, rejected = no_index;
                for (auto child = index + 1;; child = program_.nodes[child].end) {
                    const auto [active, witness] = evaluate(child);
                    if (first == no_index)
                        first = witness;
                    if (!active && (rejected == no_index || (!program_.nodes[rejected].hint && program_.nodes[witness].hint)))
                        rejected = witness;
                    const auto after = program_.nodes[child].end;
                    const bool decided =
                        all ? rejected != no_index &&
                                  (!facts_.explain || program_.nodes[rejected].hint || node.last_hint == no_index ||
                                   node.last_hint < after)
                            : active;
                    if (decided || after == node.end) {
                        if (all)
                            return {rejected == no_index, rejected == no_index ? first : rejected};
                        return active ? std::pair{true, witness} : std::pair{false, rejected};
                    }
                }
            }
        };
    } // namespace

    std::expected<ConditionResult, Failure> evaluate_condition(Uid condition, const ConditionFacts &facts) {
        const auto *program = facts.population.config().condition(condition);
        // An unknown subject handle refuses before the Condition is looked up.
        if (facts.self != no_row && facts.self_world.item_core(facts.self).id != facts.subject) {
            ConditionProgram missing;
            missing.uid = condition;
            return std::unexpected{Evaluation(missing, facts).reject("invalid-subject")};
        }
        if (!program || program->owner != facts.author) {
            ConditionProgram missing;
            missing.uid = condition;
            return std::unexpected{Evaluation(missing, facts).reject("missing-condition")};
        }
        return Evaluation(*program, facts).run();
    }
} // namespace serakki::inline next
