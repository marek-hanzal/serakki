// long-file: 384 lines; one Condition evaluation shares pinned reads, short-circuit order, and rule witness selection.
#include "condition/fn/evaluate.hpp"

#include "atmosphere/fn/effective.hpp"
#include "atmosphere/fn/phase.hpp"
#include "board-location/schema/location.hpp"
#include "condition/fn/pattern.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/group.hpp"
#include "condition/schema/scratch.hpp"
#include "condition/schema/witness.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter/fn/has.hpp"
#include "counter/fn/value.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "clock/schema/clock.hpp"
#include "counter/schema/value.hpp"
#include "kernel/types.hpp"
#include "location/schema/location.hpp"
#include "population/fn/board.hpp"
#include "population/fn/world.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "runtime-undo/service/rewind_guard.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/contains.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::condition {

using neon::AtmoPhaseOp;
using serakki::clock::Clock;
using neon::ClockRangeOp;
using neon::CondInstr;
using neon::CondOp;
using neon::CondProgram;
using neon::CounterRangeOp;
using neon::DefIdx;
using neon::DefRef;
using neon::Failure;
using neon::FailureField;
using neon::FailureRef;
using neon::HasCounterOp;
using neon::InSpaceOp;
using neon::kNoDef;
using neon::kNoSlot;
using neon::PatternOp;
using neon::PopRangeOp;
using neon::ProbeKind;
using serakki::query::Reach;
using neon::WireErrorCode;
using BoardLocation = serakki::board::location::Location;
using serakki::identity::Identity;
using serakki::runtime::Runtime;
using serakki::runtime::undo::Mark;
using serakki::runtime::undo::RewindGuard;
using serakki::slot::Slot;
using serakki::uid::Uid;

namespace {

[[noreturn]] void reject(
    Uid condition_uid,
    Uid author_uid,
    const char *reason,
    Witness witness = {},
    Uid counter_uid = 0
) {
    std::vector<FailureRef> references{
        {FailureField::definitions_uid, author_uid},
        {FailureField::condition_uid, condition_uid},
    };
    if (witness.group_uid) references.emplace_back(FailureField::ruleset_uid, witness.group_uid);
    if (witness.rule_index != kNoDef) references.emplace_back(FailureField::rule_index, witness.rule_index);
    references.emplace_back(FailureField::reason, reason);
    if (counter_uid) references.emplace_back(FailureField::counter_uid, counter_uid);
    throw Failure(WireErrorCode::condition_evaluation, std::move(references), "Condition evaluation failed.");
}

Result execute(
    const neon::Config &config, const CondProgram *program, Uid condition_uid,
    const Context &context, Scratch &scratch, bool explain
) {
    Runtime &runtime = context.runtime;
    const auto &items = runtime.items();
    const auto &spaces = runtime.spaces();
    const bool same_snapshot =
        context.population_mark == context.context_mark && context.context_mark == context.self_mark;

    const auto with_mark = [&](Mark mark, auto &&read) -> decltype(auto) {
        RewindGuard guard(runtime, mark);
        return read();
    };

    /*
     * A shared mark covers the entire evaluation with one rewind. Different
     * marks rewind only the reads that need their respective snapshots.
     */
    RewindGuard outer_guard(runtime, same_snapshot ? context.population_mark : runtime.undo_mark());

    Slot self_slot = context.self_slot;
    Mark self_mark = context.self_mark;
    if (self_slot != kNoSlot) {
        const Identity id = same_snapshot ? items.id(self_slot)
                                         : with_mark(self_mark, [&] { return items.id(self_slot); });
        if (id == 0 || id != context.subject_id) reject(condition_uid, context.author.uid, "invalid-subject");
    }
    if (!context.author.found()) {
        throw Failure(
            WireErrorCode::item_not_found,
            {{FailureField::item_uid, context.author.uid}},
            "Condition Item definition is missing."
        );
    }
    if (!program) reject(condition_uid, context.author.uid, "missing-condition");

    const auto code = config.cond_code(program->code);
    const auto instruction_at = [&](std::uint32_t address) -> const CondInstr & {
        return code[address - program->code.begin];
    };

    /*
     * Origin and subject probes run before the boolean tree because invalid
     * context must fail even when a different branch could decide the result.
     */
    bool origin_checked = false;
    bool origin_space_resolved = false;
    Slot cached_origin_space = kNoSlot;
    const auto resolve_origin_space = [&]() noexcept -> Slot {
        if (!origin_space_resolved) {
            origin_space_resolved = true;
            if (context.origin) {
                if (self_slot != kNoSlot && items.location(self_slot).space == context.origin->space) {
                    cached_origin_space = items.space_slot(self_slot);
                } else {
                    cached_origin_space = spaces.find(context.origin->space);
                }
            }
        }
        return cached_origin_space;
    };
    for (const auto &probe : config.cond_probes(program->probes)) {
        const Witness witness{probe.group_uid, probe.rule_index};
        if (probe.kind == ProbeKind::origin) {
            if (origin_checked) continue;
            if (!context.origin) reject(condition_uid, context.author.uid, "missing-origin", witness);
            const auto check_origin = [&] {
                const Slot space_slot = same_snapshot ? resolve_origin_space() : spaces.find(context.origin->space);
                if (space_slot == kNoSlot) {
                    std::vector<FailureRef> references;
                    if (context.origin->space) references.emplace_back(FailureField::space, context.origin->space);
                    throw Failure(
                        WireErrorCode::space_not_found, std::move(references), "Condition origin Space is missing."
                    );
                }
                const auto &definition = config.space(spaces[space_slot].active_def);
                if (!serakki::space::contains(definition, context.origin->x, context.origin->y))
                    reject(condition_uid, context.author.uid, "invalid-origin", witness);
            };
            if (same_snapshot)
                check_origin();
            else
                with_mark(context.context_mark, check_origin);
            origin_checked = true;
        } else {
            if (self_slot == kNoSlot && context.subject_id != 0) {
                if (same_snapshot) {
                    self_slot = items.find(context.subject_id);
                    self_mark = context.population_mark;
                } else {
                    self_slot = with_mark(context.population_mark, [&] { return items.find(context.subject_id); });
                    self_mark = context.population_mark;
                    if (self_slot == kNoSlot) {
                        self_slot = with_mark(context.context_mark, [&] { return items.find(context.subject_id); });
                        self_mark = context.context_mark;
                    }
                }
            }
            if (self_slot == kNoSlot)
                reject(condition_uid, context.author.uid, "missing-subject", witness, probe.counter_uid);
        }
    }

    /*
     * Resolve missing numeric Counters before reading rule operands. The
     * mask handles the common case with no explanation to produce.
     */
    if (program->prereqs.count > 0) {
        const auto check_prerequisites = [&]() -> std::uint32_t {
            if (!explain && program->prereq_all_under64) {
                if ((items.counter_mask(self_slot) & program->prereq_mask64) == program->prereq_mask64)
                    return kNoDef;
            }
            std::uint32_t missing_instruction = kNoDef;
            for (const auto &prerequisite : config.cond_prereqs(program->prereqs)) {
                if (serakki::counter::has(items, self_slot, prerequisite.counter.idx)) continue;
                if (missing_instruction == kNoDef) missing_instruction = prerequisite.instr;
                if (!explain || instruction_at(prerequisite.instr).has_hint) {
                    missing_instruction = prerequisite.instr;
                    break;
                }
            }
            return missing_instruction;
        };
        const std::uint32_t missing =
            same_snapshot ? check_prerequisites() : with_mark(self_mark, check_prerequisites);
        if (missing != kNoDef) {
            const auto &instruction = instruction_at(missing);
            return {false, condition_uid, {instruction.group_uid, instruction.rule_index}, explain && instruction.has_hint};
        }
    }

    const Clock population_clock = same_snapshot ? runtime.time()
                                                : with_mark(context.population_mark, [&] { return runtime.time(); });
    const auto evaluate_rule = [&](const CondInstr &instruction) -> bool {
        const auto &operand = config.cond_operand(instruction.operand);
        switch (instruction.op) {
        case CondOp::has_counter: {
            const auto &rule = std::get<HasCounterOp>(operand);
            const auto has_counter = [&] { return serakki::counter::has(items, self_slot, rule.counter.idx); };
            return same_snapshot ? has_counter() : with_mark(self_mark, has_counter);
        }
        case CondOp::counter_range: {
            const auto &range = std::get<CounterRangeOp>(operand);
            const auto read_counter = [&] { return serakki::counter::value(items, self_slot, range.counter.idx); };
            const auto value = same_snapshot ? read_counter() : with_mark(self_mark, read_counter);
            const std::int32_t units = value->units;
            if (range.min_v && (range.min_inc ? units < range.min_v->units : units <= range.min_v->units))
                return false;
            if (range.max_v && (range.max_inc ? units > range.max_v->units : units >= range.max_v->units))
                return false;
            return true;
        }
        case CondOp::clock_range: {
            const auto &range = std::get<ClockRangeOp>(operand);
            const std::uint32_t now = population_clock.milliseconds;
            return range.from.milliseconds <= range.until.milliseconds
                       ? (now >= range.from.milliseconds && now < range.until.milliseconds)
                       : (now >= range.from.milliseconds || now < range.until.milliseconds);
        }
        case CondOp::pop_range: {
            const auto &range = std::get<PopRangeOp>(operand);
            if (!range.max_c && range.min_c.value_or(0) == 0) return true;
            const std::uint64_t stop_at = range.max_c ? (*range.max_c + 1) : range.min_c.value_or(0);
            const BoardLocation origin = context.origin.value_or(BoardLocation{});
            const auto read_population = [&]() -> std::uint64_t {
                if (range.query.reach == Reach::world) {
                    return serakki::population::world(runtime.population(), items.count(), range.query.selector);
                }
                const Slot space_slot = same_snapshot ? resolve_origin_space() : spaces.find(origin.space);
                if (space_slot == kNoSlot) return 0;
                return serakki::population::board(spaces[space_slot], config, range.query, {origin.x, origin.y}, stop_at);
            };
            const std::uint64_t count = same_snapshot ? read_population()
                                                      : with_mark(context.population_mark, read_population);
            return (!range.min_c || count >= *range.min_c) && (!range.max_c || count <= *range.max_c);
        }
        case CondOp::pattern: {
            const auto &rule = std::get<PatternOp>(operand);
            const auto matches_pattern = [&] {
                const Slot space_slot = same_snapshot ? resolve_origin_space() : spaces.find(context.origin->space);
                return pattern(rule, *context.origin, space_slot == kNoSlot ? nullptr : &spaces[space_slot], config);
            };
            return same_snapshot ? matches_pattern() : with_mark(context.population_mark, matches_pattern);
        }
        case CondOp::in_space: {
            const auto &rule = std::get<InSpaceOp>(operand);
            const auto matches_space = [&] {
                const Slot space_slot = same_snapshot ? resolve_origin_space() : spaces.find(context.origin->space);
                return space_slot != kNoSlot && spaces[space_slot].active_def == rule.space.idx;
            };
            return same_snapshot ? matches_space() : with_mark(context.context_mark, matches_space);
        }
        case CondOp::atmo_phase: {
            const auto &rule = std::get<AtmoPhaseOp>(operand);
            /*
             * The Space and its override belong to the context snapshot.
             * Its phase is evaluated at the pinned population clock.
             */
            const auto matches_phase = [&] {
                const Slot space_slot = rule.named_space.uid != 0
                    ? spaces.find(0, rule.named_space.uid)
                    : (same_snapshot ? resolve_origin_space() : spaces.find(context.origin->space));
                if (space_slot == kNoSlot) return false;
                if (serakki::atmosphere::effective(spaces[space_slot], config).uid != rule.atmosphere.uid)
                    return false;
                return rule.phase.uid == 0 ||
                       serakki::atmosphere::phase(config.atmosphere(rule.atmosphere.idx), population_clock) == rule.phase.idx;
            };
            return same_snapshot ? matches_phase() : with_mark(context.context_mark, matches_phase);
        }
        case CondOp::group_and:
        case CondOp::group_or:
            throw std::logic_error("Group instruction in primitive evaluator.");
        }
        std::unreachable();
    };

    if (program->code.count == 1) {
        const auto &instruction = code[0];
        const bool active = evaluate_rule(instruction) != instruction.inverted;
        return {active, condition_uid, {instruction.group_uid, instruction.rule_index},
                !active && explain && instruction.has_hint};
    }

    /*
     * An AND group may read beyond the first false child to find a hint.
     * Keeping witness selection in the walk preserves the deciding rule.
     */
    auto &groups = scratch.groups;
    groups.clear();
    const std::uint32_t end = program->code.begin + program->code.count;
    std::uint32_t cursor = program->code.begin;
    while (cursor != end) {
        const std::uint32_t address = cursor++;
        const auto &instruction = instruction_at(address);
        if (instruction.op == CondOp::group_and || instruction.op == CondOp::group_or) {
            groups.push_back({address, kNoDef, kNoDef});
            continue;
        }
        bool active = evaluate_rule(instruction) != instruction.inverted;
        std::uint32_t witness = address;
        while (!groups.empty()) {
            auto &group = groups.back();
            const auto &head = instruction_at(group.head);
            if (group.first_witness == kNoDef) group.first_witness = witness;
            if (!active && (group.rejected_witness == kNoDef ||
                            (!instruction_at(group.rejected_witness).has_hint && instruction_at(witness).has_hint)))
                group.rejected_witness = witness;
            const bool is_and = head.op == CondOp::group_and;
            const bool decided =
                is_and ? (group.rejected_witness != kNoDef &&
                          (!explain || instruction_at(group.rejected_witness).has_hint ||
                           head.last_hint == kNoDef || cursor > head.last_hint))
                       : active;
            if (!decided && cursor < head.end) break;
            cursor = head.end;
            if (is_and) active = group.rejected_witness == kNoDef;
            if (is_and || !active) {
                witness = group.rejected_witness == kNoDef ? group.first_witness : group.rejected_witness;
            }
            groups.pop_back();
        }
        if (groups.empty()) {
            const auto &selected = instruction_at(witness);
            return {active, condition_uid, {selected.group_uid, selected.rule_index}, !active && explain && selected.has_hint};
        }
    }
    reject(condition_uid, context.author.uid, "empty-condition");
}

}

Result evaluate(DefRef reference, const Context &context, Scratch &scratch, bool explain) {
    const auto &config = context.runtime.config();
    const CondProgram *program = reference.found() ? &config.condition(reference.idx) : nullptr;
    if (program && (program->owner_item != context.author.idx || program->uid != reference.uid)) program = nullptr;
    return execute(config, program, reference.uid, context, scratch, explain);
}

Result evaluate(DefIdx index, const Context &context, Scratch &scratch, bool explain) {
    const auto &config = context.runtime.config();
    const auto &program = config.condition(index);
    return execute(config, &program, program.uid, context, scratch, explain);
}

}
