// long-file: 394 lines; compiles and registers one Item's Condition programs and their shared tables.
#include "condition/fn/compile.hpp"

#include "atmosphere/fn/find.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "atmosphere/schema/phase.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "condition/schema/atmosphere_phase.hpp"
#include "condition/schema/catalog.hpp"
#include "condition/schema/clock_range.hpp"
#include "condition/schema/counter_range.hpp"
#include "condition/schema/has_counter.hpp"
#include "condition/schema/in_space.hpp"
#include "condition/schema/instruction.hpp"
#include "condition/schema/instruction_index.hpp"
#include "condition/schema/operand.hpp"
#include "condition/schema/operation.hpp"
#include "condition/schema/pattern.hpp"
#include "condition/schema/pattern_cell.hpp"
#include "condition/schema/population_range.hpp"
#include "condition/schema/prerequisite.hpp"
#include "condition/schema/probe.hpp"
#include "condition/schema/program.hpp"
#include "condition/schema/rule_index.hpp"
#include "config/fn/claim.hpp"
#include "config/schema/builder.hpp"
#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/value.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "flat-map/fn/edit.hpp"
#include "query/fn/read.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "selector/fn/read.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/fn/read.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "skb3-value/schema/iterator.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/fn/find.hpp"
#include "uid/fn/read.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <array>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::condition {

    namespace value = skb3::value;

    using serakki::config::Builder;
    using skb3::value::Value;
    using uid::Uid;

    namespace {

        [[noreturn]] void bad_condition(const char *message = "Invalid Condition operand.") {
            throw error::make(serakki::error::WireErrorCode::invalid_message, message);
        }

        Program compile(Value root, Uid uid, definition::Index owner_item, Catalog &catalog, Builder &builder) {
            const auto read_counter = [&counters = builder.config.counters](Value uid_value) {
                const Uid counter_uid = uid::read(uid_value);
                const definition::Reference counter{counter_uid, serakki::counter::find(counters, counter_uid)};
                if (!definition::found(counter)) {
                    bad_condition("Condition Counter definition is missing.");
                }
                return counter;
            };

            Program program;
            program.uid = uid;
            program.owner_item = owner_item;
            program.code.begin = static_cast<InstructionIndex>(catalog.code.size());
            program.probes.begin = static_cast<std::uint32_t>(catalog.probes.size());
            program.prerequisites.begin = static_cast<std::uint32_t>(catalog.prerequisites.size());

            /*
             * A group frame stays on the stack until its children have been emitted.
             * Only then can its instruction record the end and last hint of its subtree.
             */
            struct Frame {
                Value node;
                Uid group_uid = 0;
                RuleIndex rule_index = kNoRule;
                std::uint32_t depth = 0;
                bool inverted = false;
                std::optional<InstructionIndex> head{};
                RuleIndex next_child = 0;
                Uid child_group_uid = 0;
                Value children{};
            };

            std::vector<Frame> stack;
            stack.push_back({.node = root, .rule_index = 0});
            InstructionIndex last_hint = kNoInstruction;

            while (!stack.empty()) {
                auto &frame = stack.back();
                if (frame.head) {
                    if (frame.next_child < value::size(frame.children)) {
                        const RuleIndex child_index = frame.next_child++;
                        const Value child = value::element(frame.children, child_index);
                        stack.push_back(
                            {
                                .node = child,
                                .group_uid = frame.child_group_uid,
                                .rule_index = child_index,
                                .depth = frame.depth + 1,
                                .inverted = frame.inverted,
                            }
                        );
                    } else {
                        auto &group_instruction = catalog.code[*frame.head];
                        group_instruction.end = static_cast<InstructionIndex>(catalog.code.size());
                        if (last_hint != kNoInstruction && last_hint > *frame.head) {
                            group_instruction.last_hint = last_hint;
                        }
                        stack.pop_back();
                    }
                    continue;
                }

                const Value node = frame.node;
                const Uid group_uid = frame.group_uid;
                const RuleIndex rule_index = frame.rule_index;
                const auto address = static_cast<InstructionIndex>(catalog.code.size());

                const auto [type, negated, hint, operands] = value::tuple<4>(node);
                const auto kind = value::text(type);
                const bool inverted = frame.inverted != value::flag(negated);

                if (kind == "group") {
                    const auto [uid_value, authored_operator, children] = value::tuple<3>(operands);
                    const Uid child_group_uid = uid::read(uid_value);
                    builder.rule_group_uids.push_back(child_group_uid);
                    if (!value::is_array(children)) {
                        bad_condition();
                    }
                    if (value::size(children) == 0) {
                        bad_condition("Condition group must have at least one child.");
                    }
                    const auto group_operator = value::text(authored_operator);
                    if (group_operator != "and" && group_operator != "or") {
                        bad_condition();
                    }
                    Instruction head{};
                    head.operation =
                        ((group_operator == "and") != inverted) ? Operation::group_and : Operation::group_or;
                    catalog.code.push_back(head);
                    frame.head = address;
                    frame.child_group_uid = child_group_uid;
                    frame.children = children;
                    frame.next_child = 0;
                    frame.inverted = inverted;
                    program.stack_depth = std::max(program.stack_depth, frame.depth + 1);
                    continue;
                }

                Instruction instruction{};
                instruction.inverted = inverted;
                instruction.has_hint = value::flag(hint);
                instruction.group_uid = group_uid;
                instruction.rule_index = rule_index;
                instruction.end = address + 1;

                const auto operand_index = static_cast<std::uint32_t>(catalog.operands.size());
                Operand operand{};

                if (kind == "has-counter") {
                    instruction.operation = Operation::has_counter;
                    const definition::Reference counter = read_counter(value::tuple<1>(operands).front());
                    operand = HasCounter{counter};
                    catalog.probes.push_back({Probe::Kind::counter, counter.uid, group_uid, rule_index});
                } else if (kind == "counter") {
                    instruction.operation = Operation::counter_range;
                    const auto [counter_uid, min, max, min_inclusive, max_inclusive] = value::tuple<5>(operands);
                    const definition::Reference counter = read_counter(counter_uid);
                    CounterRange range{};
                    range.counter = counter;
                    if (const auto minimum = value::optional(min)) {
                        const auto value = serakki::counter::admit(value::integer(*minimum));
                        if (!value) {
                            bad_condition();
                        }
                        range.minimum = *value;
                    }
                    if (const auto maximum = value::optional(max)) {
                        const auto value = serakki::counter::admit(value::integer(*maximum));
                        if (!value) {
                            bad_condition();
                        }
                        range.maximum = *value;
                    }
                    if (!range.minimum && !range.maximum) {
                        bad_condition();
                    }
                    if (range.minimum && range.maximum && range.maximum->units < range.minimum->units) {
                        bad_condition();
                    }
                    range.minimum_inclusive = value::flag(min_inclusive, true);
                    range.maximum_inclusive = value::flag(max_inclusive, true);
                    operand = range;
                    catalog.probes.push_back({Probe::Kind::counter, counter.uid, group_uid, rule_index});
                    catalog.prerequisites.push_back({counter, address});
                    if (counter.index < 64) {
                        program.prerequisite_mask |= (std::uint64_t{1} << counter.index);
                    } else {
                        program.prerequisites_fit_mask = false;
                    }
                } else if (kind == "time") {
                    instruction.operation = Operation::clock_range;
                    const auto [min, max] = value::tuple<2>(operands);
                    const auto minimum = serakki::clock::admit(value::integer(min));
                    const auto maximum = serakki::clock::admit(value::integer(max));
                    if (!minimum || !maximum) {
                        bad_condition();
                    }
                    operand = ClockRange{*minimum, *maximum};
                } else if (kind == "range") {
                    instruction.operation = Operation::population_range;
                    const auto [authored_query, min, max] = value::tuple<3>(operands);
                    const auto query = serakki::query::read(authored_query, builder.config, true);
                    if (query.selector.kind != serakki::selector::Kind::any &&
                        !definition::found(query.selector.target)) {
                        bad_condition("Condition range selector definition is missing.");
                    }
                    PopulationRange range{};
                    range.query = query;
                    if (const auto minimum = value::optional(min)) {
                        range.minimum = value::unsigned_integer(*minimum);
                    }
                    if (const auto maximum = value::optional(max)) {
                        range.maximum = value::unsigned_integer(*maximum);
                    }
                    if (!range.minimum && !range.maximum) {
                        bad_condition();
                    }
                    if (range.minimum && range.maximum && *range.maximum < *range.minimum) {
                        bad_condition();
                    }
                    operand = range;
                    if (query.reach != serakki::query::Reach::world) {
                        catalog.probes.push_back(
                            {.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index}
                        );
                    }
                } else if (kind == "pattern") {
                    instruction.operation = Operation::pattern;
                    const auto [cells] = value::tuple<1>(operands);
                    if (!value::is_array(cells) || value::size(cells) == 0 || value::size(cells) > 8) {
                        bad_condition();
                    }
                    Pattern pattern{};
                    pattern.cells.begin = static_cast<std::uint32_t>(catalog.pattern_cells.size());
                    pattern.occupancy_only = true;
                    std::uint16_t seen_mask = 0;
                    catalog.probes.push_back(
                        {.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index}
                    );
                    for (const auto cell_value : cells) {
                        const auto [dx, dy, expectation] = value::tuple<3>(cell_value);
                        const auto offset_x = value::integer(dx);
                        const auto offset_y = value::integer(dy);
                        if (offset_x < -1 || offset_x > 1 || offset_y < -1 || offset_y > 1 ||
                            (offset_x == 0 && offset_y == 0)) {
                            bad_condition();
                        }
                        const unsigned bit = static_cast<unsigned>((offset_y + 1) * 3 + (offset_x + 1));
                        if (seen_mask & (std::uint16_t{1} << bit)) {
                            bad_condition();
                        }
                        seen_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                        PatternCell cell{};
                        cell.offset_x = static_cast<std::int8_t>(offset_x);
                        cell.offset_y = static_cast<std::int8_t>(offset_y);
                        if (value::is_string(expectation) && value::text(expectation) == "empty") {
                            cell.expect_empty = true;
                            pattern.empty_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                        } else {
                            cell.selector = serakki::selector::read(expectation, builder.config);
                            if (cell.selector.kind == serakki::selector::Kind::any) {
                                pattern.required_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                            } else {
                                pattern.occupancy_only = false;
                                if (!definition::found(cell.selector.target)) {
                                    bad_condition("Condition pattern selector definition is missing.");
                                }
                            }
                        }
                        catalog.pattern_cells.push_back(cell);
                    }
                    pattern.cells.count =
                        static_cast<std::uint32_t>(catalog.pattern_cells.size()) - pattern.cells.begin;
                    operand = pattern;
                } else if (kind == "in-space") {
                    instruction.operation = Operation::in_space;
                    const Uid space_uid = uid::read(value::tuple<1>(operands).front());
                    const definition::Reference space{space_uid,
                                                      serakki::space::find(builder.config.spaces, space_uid)};
                    if (!definition::found(space)) {
                        bad_condition("Condition Space definition is missing.");
                    }
                    operand = InSpace{space};
                    catalog.probes.push_back(
                        {.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index}
                    );
                } else if (kind == "atmosphere-phase") {
                    instruction.operation = Operation::atmosphere_phase;
                    AtmospherePhase phase_rule{};
                    const auto [authored_space, authored_atmosphere, authored_phase] = value::tuple<3>(operands);
                    const auto [space_type, authored_space_uid, owner] = value::tuple<3>(authored_space);
                    const auto space_kind = value::text(space_type);
                    if (space_kind == "origin") {
                        catalog.probes.push_back(
                            {.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index}
                        );
                    } else if (space_kind == "space") {
                        const Uid space_uid = uid::read(authored_space_uid);
                        phase_rule.named_space = {space_uid, space::find(builder.config.spaces, space_uid)};
                        if (!definition::found(phase_rule.named_space)) {
                            bad_condition("Condition Space definition is missing.");
                        }
                    } else {
                        bad_condition();
                    }
                    const auto &atmospheres = builder.config.atmospheres;
                    const Uid atmosphere_uid = uid::read(authored_atmosphere);
                    phase_rule.atmosphere = {atmosphere_uid, atmosphere::find(atmospheres, atmosphere_uid)};
                    if (!definition::found(phase_rule.atmosphere)) {
                        bad_condition("Condition Atmosphere definition is missing.");
                    }
                    const Uid phase_uid = uid::read_optional(authored_phase, true);
                    if (phase_uid) {
                        const auto &phases = atmospheres.entries[phase_rule.atmosphere.index].phases;
                        const auto phase = std::ranges::find(phases, phase_uid, &serakki::atmosphere::Phase::uid);
                        if (phase == phases.end()) {
                            bad_condition("Condition phase must belong to its Atmosphere.");
                        }
                        phase_rule.phase = {phase_uid, static_cast<definition::Index>(phase - phases.begin())};
                    }
                    operand = phase_rule;
                } else {
                    bad_condition();
                }

                instruction.operand_index = operand_index;
                catalog.operands.push_back(operand);
                catalog.code.push_back(instruction);
                if (instruction.has_hint) {
                    last_hint = address;
                }
                stack.pop_back();
            }

            program.code.count = static_cast<std::uint32_t>(catalog.code.size()) - program.code.begin;
            program.probes.count = static_cast<std::uint32_t>(catalog.probes.size()) - program.probes.begin;
            program.prerequisites.count =
                static_cast<std::uint32_t>(catalog.prerequisites.size()) - program.prerequisites.begin;
            return program;
        }

    } // namespace

    void compile(Value conditions, definition::Index owner_item, Catalog &catalog, Builder &builder) {
        if (!value::is_array(conditions)) {
            bad_condition("item.conditions must be array.");
        }
        for (const auto condition : conditions) {
            const auto [uid_value, root] = value::tuple<2>(condition);
            const Uid uid = uid::read(uid_value);
            config::claim(builder, uid);
            const auto index = static_cast<definition::Index>(catalog.programs.size());
            flat_map::insert_or_assign(catalog.by_uid, uid, index);
            catalog.programs.push_back(compile(root, uid, owner_item, catalog, builder));
        }
    }

} // namespace serakki::condition
