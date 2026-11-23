// long-file: 319 lines; compiles and registers one Item's Condition programs and their shared tables.
#include "condition/fn/compile.hpp"

#include "config/fn/claim.hpp"
#include "skb3-value/fn/unsigned_integer.hpp"
#include "uid/fn/read.hpp"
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
#include "condition/schema/operand.hpp"
#include "condition/schema/operation.hpp"
#include "condition/schema/pattern.hpp"
#include "condition/schema/pattern_cell.hpp"
#include "condition/schema/population_range.hpp"
#include "condition/schema/prerequisite.hpp"
#include "condition/schema/probe.hpp"
#include "condition/schema/program.hpp"
#include "config/schema/config.hpp"
#include "config/schema/builder.hpp"
#include "config/schema/slice.hpp"
#include "counter/fn/admit.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/def_ref.hpp"
#include "error/failure.hpp"
#include "kernel/flat_map.hpp"
#include "query/fn/read.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "selector/fn/read.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"
#include "skb3-value/schema/value.hpp"
#include "space/fn/find.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace serakki::condition {

using serakki::config::Builder;
using neon::DefIdx;
using neon::DefRef;
using neon::kNoDef;
using skb3::value::Value;
using uid::Uid;

namespace {

[[noreturn]] void bad_condition(const char *message = "Invalid Condition operand.") {
    throw neon::Failure(neon::WireErrorCode::invalid_message, message);
}

Program compile(Value authored, Uid uid, DefIdx owner_item, Catalog &catalog, Builder &builder) {
    const auto read_counter = [&counters = builder.config.counters](Value rule) {
        const Uid counter_uid = uid::read(rule.at("counterUid"));
        const DefRef counter{counter_uid, serakki::counter::find(counters, counter_uid)};
        if (!counter.found()) bad_condition("Condition Counter definition is missing.");
        return counter;
    };

    Program program;
    program.uid = uid;
    program.owner_item = owner_item;
    program.code.begin = static_cast<std::uint32_t>(catalog.code.size());
    program.probes.begin = static_cast<std::uint32_t>(catalog.probes.size());
    program.prerequisites.begin = static_cast<std::uint32_t>(catalog.prerequisites.size());

    /*
     * A group frame stays on the stack until its children have been emitted.
     * Only then can its instruction record the end and last hint of its subtree.
     */
    struct Frame {
        Value node;
        Uid group_uid = 0;
        std::uint32_t rule_index = kNoDef;
        std::uint32_t depth = 0;
        bool inverted = false;
        std::optional<std::uint32_t> head{};
        std::uint32_t next_child = 0;
        Uid child_group_uid = 0;
        Value children{};
    };

    std::vector<Frame> stack;
    stack.push_back({.node = authored.at("root"), .rule_index = 0});
    std::uint32_t last_hint = kNoDef;

    while (!stack.empty()) {
        auto &frame = stack.back();
        if (frame.head) {
            if (frame.next_child < frame.children.size()) {
                const std::uint32_t child_index = frame.next_child++;
                const Value child = frame.children.elem(child_index);
                stack.push_back({
                    .node = child,
                    .group_uid = frame.child_group_uid,
                    .rule_index = child_index,
                    .depth = frame.depth + 1,
                    .inverted = frame.inverted,
                });
            } else {
                auto &group_instruction = catalog.code[*frame.head];
                group_instruction.end = static_cast<std::uint32_t>(catalog.code.size());
                if (last_hint != kNoDef && last_hint > *frame.head) group_instruction.last_hint = last_hint;
                stack.pop_back();
            }
            continue;
        }

        const Value node = frame.node;
        const Uid group_uid = frame.group_uid;
        const std::uint32_t rule_index = frame.rule_index;
        const auto address = static_cast<std::uint32_t>(catalog.code.size());

        if (!node.is_object()) bad_condition();
        const auto kind = node.at("type").as_string();
        const bool inverted = frame.inverted != node.flag("not", false);

        if (kind == "group") {
            const Uid child_group_uid = uid::read(node.at("uid"));
            builder.rule_group_uids.push_back(child_group_uid);
            const Value children = node.at("children");
            if (!children.is_array()) bad_condition();
            if (children.size() == 0) bad_condition("Condition group must have at least one child.");
            const auto group_operator = node.at("operator").as_string();
            if (group_operator != "and" && group_operator != "or") bad_condition();
            Instruction head{};
            head.operation = ((group_operator == "and") != inverted) ? Operation::group_and : Operation::group_or;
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
        instruction.has_hint = node.flag("hasHint", false);
        instruction.group_uid = group_uid;
        instruction.rule_index = rule_index;
        instruction.end = address + 1;

        const auto operand_index = static_cast<std::uint32_t>(catalog.operands.size());
        Operand operand{};

        if (kind == "has-counter") {
            instruction.operation = Operation::has_counter;
            const DefRef counter = read_counter(node);
            operand = HasCounter{counter};
            catalog.probes.push_back({Probe::Kind::counter, counter.uid, group_uid, rule_index});
        } else if (kind == "counter") {
            instruction.operation = Operation::counter_range;
            const DefRef counter = read_counter(node);
            CounterRange range{};
            range.counter = counter;
            if (const auto minimum = node.find("min")) {
                const auto value = serakki::counter::admit(minimum->as_integer());
                if (!value) bad_condition();
                range.minimum = *value;
            }
            if (const auto maximum = node.find("max")) {
                const auto value = serakki::counter::admit(maximum->as_integer());
                if (!value) bad_condition();
                range.maximum = *value;
            }
            if (!range.minimum && !range.maximum) bad_condition();
            if (range.minimum && range.maximum && range.maximum->units < range.minimum->units) bad_condition();
            range.minimum_inclusive = node.flag("minInclusive", true);
            range.maximum_inclusive = node.flag("maxInclusive", true);
            operand = range;
            catalog.probes.push_back({Probe::Kind::counter, counter.uid, group_uid, rule_index});
            catalog.prerequisites.push_back({counter, address});
            if (counter.idx < 64) {
                program.prerequisite_mask |= (std::uint64_t{1} << counter.idx);
            } else {
                program.prerequisites_fit_mask = false;
            }
        } else if (kind == "time") {
            instruction.operation = Operation::clock_range;
            const auto minimum = serakki::clock::admit(node.at("min").as_integer());
            const auto maximum = serakki::clock::admit(node.at("max").as_integer());
            if (!minimum || !maximum) bad_condition();
            operand = ClockRange{*minimum, *maximum};
        } else if (kind == "range") {
            instruction.operation = Operation::population_range;
            const auto query = serakki::query::read(node.at("query"), builder.config, true);
            if (query.selector.kind != serakki::selector::Kind::any && !query.selector.target.found())
                bad_condition("Condition range selector definition is missing.");
            PopulationRange range{};
            range.query = query;
            if (const auto minimum = node.find("min")) range.minimum = skb3::value::unsigned_integer(*minimum);
            if (const auto maximum = node.find("max")) range.maximum = skb3::value::unsigned_integer(*maximum);
            if (!range.minimum && !range.maximum) bad_condition();
            if (range.minimum && range.maximum && *range.maximum < *range.minimum) bad_condition();
            operand = range;
            if (query.reach != serakki::query::Reach::world)
                catalog.probes.push_back({.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index});
        } else if (kind == "pattern") {
            instruction.operation = Operation::pattern;
            const Value cells = node.at("cells");
            if (!cells.is_array() || cells.size() == 0 || cells.size() > 8) bad_condition();
            Pattern pattern{};
            pattern.cells.begin = static_cast<std::uint32_t>(catalog.pattern_cells.size());
            pattern.occupancy_only = true;
            std::uint16_t seen_mask = 0;
            catalog.probes.push_back({.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index});
            for (const auto cell_value : cells) {
                const auto offset_x = cell_value.at("dx").as_integer();
                const auto offset_y = cell_value.at("dy").as_integer();
                if (offset_x < -1 || offset_x > 1 || offset_y < -1 || offset_y > 1 ||
                    (offset_x == 0 && offset_y == 0))
                    bad_condition();
                const unsigned bit = static_cast<unsigned>((offset_y + 1) * 3 + (offset_x + 1));
                if (seen_mask & (std::uint16_t{1} << bit)) bad_condition();
                seen_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                PatternCell cell{};
                cell.offset_x = static_cast<std::int8_t>(offset_x);
                cell.offset_y = static_cast<std::int8_t>(offset_y);
                const Value expectation = cell_value.at("expect");
                if (expectation.is_string() && expectation.as_string() == "empty") {
                    cell.expect_empty = true;
                    pattern.empty_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                } else {
                    cell.selector = serakki::selector::read(expectation, builder.config);
                    if (cell.selector.kind == serakki::selector::Kind::any) {
                        pattern.required_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                    } else {
                        pattern.occupancy_only = false;
                        if (!cell.selector.target.found())
                            bad_condition("Condition pattern selector definition is missing.");
                    }
                }
                catalog.pattern_cells.push_back(cell);
            }
            pattern.cells.count = static_cast<std::uint32_t>(catalog.pattern_cells.size()) - pattern.cells.begin;
            operand = pattern;
        } else if (kind == "in-space") {
            instruction.operation = Operation::in_space;
            const Uid space_uid = uid::read(node.at("spaceUid"));
            const DefRef space{space_uid, serakki::space::find(builder.config.spaces, space_uid)};
            if (!space.found()) bad_condition("Condition Space definition is missing.");
            operand = InSpace{space};
            catalog.probes.push_back({.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index});
        } else if (kind == "atmosphere-phase") {
            instruction.operation = Operation::atmosphere_phase;
            AtmospherePhase phase_rule{};
            const Value space_value = node.at("space");
            const auto space_kind = space_value.at("type").as_string();
            if (space_kind == "origin") {
                catalog.probes.push_back({.kind = Probe::Kind::origin, .group_uid = group_uid, .rule_index = rule_index});
            } else if (space_kind == "space") {
                const Uid space_uid = uid::read(space_value.at("spaceUid"));
                phase_rule.named_space = {space_uid, space::find(builder.config.spaces, space_uid)};
                if (!phase_rule.named_space.found()) bad_condition("Condition Space definition is missing.");
            } else {
                bad_condition();
            }
            const auto &atmospheres = builder.config.atmospheres;
            const Uid atmosphere_uid = uid::read(node.at("atmosphereUid"));
            phase_rule.atmosphere = {atmosphere_uid, atmosphere::find(atmospheres, atmosphere_uid)};
            if (!phase_rule.atmosphere.found()) bad_condition("Condition Atmosphere definition is missing.");
            const Uid phase_uid = uid::read(node, "phaseUid", true);
            if (phase_uid) {
                const auto &phases = atmospheres.entries[phase_rule.atmosphere.idx].phases;
                const auto phase = std::ranges::find(phases, phase_uid, &serakki::atmosphere::Phase::uid);
                if (phase == phases.end()) bad_condition("Condition phase must belong to its Atmosphere.");
                phase_rule.phase = {phase_uid, static_cast<DefIdx>(phase - phases.begin())};
            }
            operand = phase_rule;
        } else {
            bad_condition();
        }

        instruction.operand = operand_index;
        catalog.operands.push_back(operand);
        catalog.code.push_back(instruction);
        if (instruction.has_hint) last_hint = address;
        stack.pop_back();
    }

    program.code.count = static_cast<std::uint32_t>(catalog.code.size()) - program.code.begin;
    program.probes.count = static_cast<std::uint32_t>(catalog.probes.size()) - program.probes.begin;
    program.prerequisites.count = static_cast<std::uint32_t>(catalog.prerequisites.size()) - program.prerequisites.begin;
    return program;
}

} // namespace

void compile(Value conditions, DefIdx owner_item, Catalog &catalog, Builder &builder) {
    if (!conditions.is_array()) bad_condition("item.conditions must be array.");
    for (const auto condition : conditions) {
        const Uid uid = uid::read(condition.at("uid"));
        config::claim(builder, uid);
        const auto index = static_cast<DefIdx>(catalog.programs.size());
        catalog.by_uid.insert_or_assign(uid, index);
        catalog.programs.push_back(compile(condition, uid, owner_item, catalog, builder));
    }
}

}
