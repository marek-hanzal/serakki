// long-file: 490 lines; one Condition evaluation shares pinned reads, short-circuit order, and rule witness selection.
#include "condition/fn/evaluate.hpp"
#include "atmosphere/fn/effective.hpp"
#include "atmosphere/fn/phase.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "board-location/schema/location.hpp"
#include "clock/schema/clock.hpp"
#include "condition/fn/pattern.hpp"
#include "condition/schema/atmosphere_phase.hpp"
#include "condition/schema/catalog.hpp"
#include "condition/schema/clock_range.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/counter_range.hpp"
#include "condition/schema/group.hpp"
#include "condition/schema/has_counter.hpp"
#include "condition/schema/in_space.hpp"
#include "condition/schema/instruction.hpp"
#include "condition/schema/instruction_index.hpp"
#include "condition/schema/operation.hpp"
#include "condition/schema/population_range.hpp"
#include "condition/schema/prerequisite.hpp"
#include "condition/schema/probe.hpp"
#include "condition/schema/program.hpp"
#include "condition/schema/rule_index.hpp"
#include "condition/schema/scratch.hpp"
#include "condition/schema/witness.hpp"
#include "config/schema/config.hpp"
#include "config/schema/slice.hpp"
#include "counter/fn/has.hpp"
#include "counter/fn/value.hpp"
#include "counter/schema/value.hpp"
#include "definition/fn/found.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "location/schema/location.hpp"
#include "population/fn/board.hpp"
#include "population/fn/world.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/contains.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/mark.hpp"
#include "undo/schema/pin.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace serakki::condition {

    struct Pattern;

    using serakki::clock::Clock;
    using serakki::error::FailureField;
    using serakki::error::FailureRef;
    using serakki::error::WireErrorCode;
    using serakki::query::Reach;
    using serakki::slot::kNoSlot;
    using BoardLocation = serakki::board::location::Location;
    using serakki::identity::Identity;
    using serakki::session::Session;
    using serakki::slot::Slot;
    using serakki::uid::Uid;
    using serakki::undo::Mark;
    using serakki::undo::Pin;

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
            if (witness.group_uid) {
                references.emplace_back(FailureField::ruleset_uid, witness.group_uid);
            }
            if (witness.rule_index != kNoRule) {
                references.emplace_back(FailureField::rule_index, witness.rule_index);
            }
            references.emplace_back(FailureField::reason, reason);
            if (counter_uid) {
                references.emplace_back(FailureField::counter_uid, counter_uid);
            }
            throw error::make(
                WireErrorCode::condition_evaluation,
                std::move(references),
                "Condition evaluation failed."
            );
        }

        Result execute(
            const serakki::config::Config &config,
            const Program &program,
            const Context &context,
            Scratch &scratch,
            bool explain
        ) {
            const Uid condition_uid = program.uid;
            Session &session = context.session;
            const auto &items = session.items;
            const auto &spaces = session.spaces;
            const bool same_snapshot =
                context.population_mark == context.context_mark && context.context_mark == context.self_mark;

            const auto with_mark = [&](Mark mark, auto &&read) -> decltype(auto) {
                Pin pin(session, mark);
                return read();
            };

            /*
             * A shared mark covers the entire evaluation with one rewind. Different
             * marks rewind only the reads that need their respective snapshots.
             */
            Pin evaluation_pin(session, same_snapshot ? context.population_mark : serakki::undo::mark(session.journal));

            Slot self_slot = context.self_slot;
            Mark self_mark = context.self_mark;
            if (self_slot != kNoSlot) {
                const Identity id = same_snapshot ? items.ids[self_slot] : with_mark(self_mark, [&] {
                    return items.ids[self_slot];
                });
                if (id == 0 || id != context.subject_id) {
                    reject(condition_uid, context.author.uid, "invalid-subject");
                }
            }
            if (!definition::found(context.author)) {
                throw error::make(
                    WireErrorCode::item_not_found,
                    {{FailureField::item_uid, context.author.uid}},
                    "Condition Item definition is missing."
                );
            }

            const auto &catalog = config.conditions;
            const auto code =
                std::span<const Instruction>(catalog.code).subspan(program.code.begin, program.code.count);
            const auto instruction_at = [&](InstructionIndex address) -> const Instruction & {
                return code[address - program.code.begin];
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
                        if (self_slot != kNoSlot && items.locations[self_slot].space == context.origin->space) {
                            cached_origin_space = items.space_slots[self_slot];
                        } else {
                            cached_origin_space = serakki::space::find(spaces, context.origin->space);
                        }
                    }
                }
                return cached_origin_space;
            };
            const auto probes =
                std::span<const Probe>(catalog.probes).subspan(program.probes.begin, program.probes.count);
            for (const auto &probe : probes) {
                const Witness witness{probe.group_uid, probe.rule_index};
                if (probe.kind == Probe::Kind::origin) {
                    if (origin_checked) {
                        continue;
                    }
                    if (!context.origin) {
                        reject(condition_uid, context.author.uid, "missing-origin", witness);
                    }
                    const auto check_origin = [&] {
                        const Slot space_slot = same_snapshot ? resolve_origin_space()
                                                              : serakki::space::find(spaces, context.origin->space);
                        if (space_slot == kNoSlot) {
                            std::vector<FailureRef> references;
                            if (context.origin->space) {
                                references.emplace_back(FailureField::space, context.origin->space);
                            }
                            throw error::make(
                                WireErrorCode::space_not_found,
                                std::move(references),
                                "Condition origin Space is missing."
                            );
                        }
                        const auto &definition = config.spaces.entries[spaces.rows[space_slot].active_def];
                        if (!serakki::space::contains(definition, context.origin->x, context.origin->y)) {
                            reject(condition_uid, context.author.uid, "invalid-origin", witness);
                        }
                    };
                    if (same_snapshot) {
                        check_origin();
                    } else {
                        with_mark(context.context_mark, check_origin);
                    }
                    origin_checked = true;
                } else {
                    if (self_slot == kNoSlot && context.subject_id != 0) {
                        if (same_snapshot) {
                            self_slot = serakki::item::find(items, context.subject_id);
                            self_mark = context.population_mark;
                        } else {
                            self_slot = with_mark(context.population_mark, [&] {
                                return serakki::item::find(items, context.subject_id);
                            });
                            self_mark = context.population_mark;
                            if (self_slot == kNoSlot) {
                                self_slot = with_mark(context.context_mark, [&] {
                                    return serakki::item::find(items, context.subject_id);
                                });
                                self_mark = context.context_mark;
                            }
                        }
                    }
                    if (self_slot == kNoSlot) {
                        reject(condition_uid, context.author.uid, "missing-subject", witness, probe.counter_uid);
                    }
                }
            }

            /*
             * Resolve missing numeric Counters before reading rule operands. The
             * mask handles the common case with no explanation to produce.
             */
            if (program.prerequisites.count > 0) {
                const auto check_prerequisites = [&]() -> InstructionIndex {
                    if (!explain && program.prerequisites_fit_mask) {
                        if ((items.counter_masks[self_slot] & program.prerequisite_mask) == program.prerequisite_mask) {
                            return kNoInstruction;
                        }
                    }
                    InstructionIndex missing_instruction = kNoInstruction;
                    const auto prerequisites = std::span<const Prerequisite>(catalog.prerequisites)
                                                   .subspan(program.prerequisites.begin, program.prerequisites.count);
                    for (const auto &prerequisite : prerequisites) {
                        if (serakki::counter::has(items, self_slot, prerequisite.counter.index)) {
                            continue;
                        }
                        if (missing_instruction == kNoInstruction) {
                            missing_instruction = prerequisite.instruction;
                        }
                        if (!explain || instruction_at(prerequisite.instruction).has_hint) {
                            missing_instruction = prerequisite.instruction;
                            break;
                        }
                    }
                    return missing_instruction;
                };
                const InstructionIndex missing =
                    same_snapshot ? check_prerequisites() : with_mark(self_mark, check_prerequisites);
                if (missing != kNoInstruction) {
                    const auto &instruction = instruction_at(missing);
                    return {false,
                            condition_uid,
                            {instruction.group_uid, instruction.rule_index},
                            explain && instruction.has_hint};
                }
            }

            const Clock population_clock =
                same_snapshot ? session.header.time : with_mark(context.population_mark, [&] {
                    return session.header.time;
                });
            const auto evaluate_rule = [&](const Instruction &instruction) -> bool {
                const auto &operand = catalog.operands[instruction.operand_index];
                switch (instruction.operation) {
                case Operation::has_counter: {
                    const auto &rule = std::get<HasCounter>(operand);
                    const auto has_counter = [&] {
                        return serakki::counter::has(items, self_slot, rule.counter.index);
                    };
                    return same_snapshot ? has_counter() : with_mark(self_mark, has_counter);
                }
                case Operation::counter_range: {
                    const auto &range = std::get<CounterRange>(operand);
                    const auto read_counter = [&] {
                        return serakki::counter::value(items, self_slot, range.counter.index);
                    };
                    const auto value = same_snapshot ? read_counter() : with_mark(self_mark, read_counter);
                    const std::int32_t units = value->units;
                    if (range.minimum &&
                        (range.minimum_inclusive ? units < range.minimum->units : units <= range.minimum->units)) {
                        return false;
                    }
                    if (range.maximum &&
                        (range.maximum_inclusive ? units > range.maximum->units : units >= range.maximum->units)) {
                        return false;
                    }
                    return true;
                }
                case Operation::clock_range: {
                    const auto &range = std::get<ClockRange>(operand);
                    const std::uint32_t now = population_clock.milliseconds;
                    return range.from.milliseconds <= range.until.milliseconds
                               ? (now >= range.from.milliseconds && now < range.until.milliseconds)
                               : (now >= range.from.milliseconds || now < range.until.milliseconds);
                }
                case Operation::population_range: {
                    const auto &range = std::get<PopulationRange>(operand);
                    if (!range.maximum && range.minimum.value_or(0) == 0) {
                        return true;
                    }
                    const std::uint64_t stop_at = range.maximum ? (*range.maximum + 1) : range.minimum.value_or(0);
                    const BoardLocation origin = context.origin.value_or(BoardLocation{});
                    const auto read_population = [&]() -> std::uint64_t {
                        if (range.query.reach == Reach::world) {
                            return serakki::population::world(
                                session.population,
                                items.live_count,
                                range.query.selector
                            );
                        }
                        const Slot space_slot =
                            same_snapshot ? resolve_origin_space() : serakki::space::find(spaces, origin.space);
                        if (space_slot == kNoSlot) {
                            return 0;
                        }
                        return serakki::population::board(
                            spaces.rows[space_slot],
                            config,
                            range.query,
                            {origin.x, origin.y},
                            stop_at
                        );
                    };
                    const std::uint64_t count =
                        same_snapshot ? read_population() : with_mark(context.population_mark, read_population);
                    return (!range.minimum || count >= *range.minimum) && (!range.maximum || count <= *range.maximum);
                }
                case Operation::pattern: {
                    const auto &rule = std::get<Pattern>(operand);
                    const auto matches_pattern = [&] {
                        const Slot space_slot = same_snapshot ? resolve_origin_space()
                                                              : serakki::space::find(spaces, context.origin->space);
                        return pattern(
                            rule,
                            *context.origin,
                            space_slot == kNoSlot ? nullptr : &spaces.rows[space_slot],
                            config
                        );
                    };
                    return same_snapshot ? matches_pattern() : with_mark(context.population_mark, matches_pattern);
                }
                case Operation::in_space: {
                    const auto &rule = std::get<InSpace>(operand);
                    const auto matches_space = [&] {
                        const Slot space_slot = same_snapshot ? resolve_origin_space()
                                                              : serakki::space::find(spaces, context.origin->space);
                        return space_slot != kNoSlot && spaces.rows[space_slot].active_def == rule.space.index;
                    };
                    return same_snapshot ? matches_space() : with_mark(context.context_mark, matches_space);
                }
                case Operation::atmosphere_phase: {
                    const auto &rule = std::get<AtmospherePhase>(operand);
                    /*
                     * The Space and its override belong to the context snapshot.
                     * Its phase is evaluated at the pinned population clock.
                     */
                    const auto matches_phase = [&] {
                        const Slot space_slot =
                            rule.named_space.uid != 0
                                ? serakki::space::address::find(spaces.by_address, {0, rule.named_space.uid})
                                : (same_snapshot ? resolve_origin_space()
                                                 : serakki::space::find(spaces, context.origin->space));
                        if (space_slot == kNoSlot) {
                            return false;
                        }
                        if (serakki::atmosphere::effective(spaces.rows[space_slot], config).uid !=
                            rule.atmosphere.uid) {
                            return false;
                        }
                        return rule.phase.uid == 0 || serakki::atmosphere::phase(
                                                          config.atmospheres.entries[rule.atmosphere.index],
                                                          population_clock
                                                      ) == rule.phase.index;
                    };
                    return same_snapshot ? matches_phase() : with_mark(context.context_mark, matches_phase);
                }
                case Operation::group_and:
                case Operation::group_or:
                    throw std::logic_error("Group instruction in primitive evaluator.");
                }
                std::unreachable();
            };

            if (program.code.count == 1) {
                const auto &instruction = code[0];
                const bool active = evaluate_rule(instruction) != instruction.inverted;
                return {active,
                        condition_uid,
                        {instruction.group_uid, instruction.rule_index},
                        !active && explain && instruction.has_hint};
            }

            /*
             * An AND group may read beyond the first false child to find a hint.
             * Keeping witness selection in the walk preserves the deciding rule.
             */
            auto &groups = scratch.groups;
            groups.clear();
            const InstructionIndex end = program.code.begin + program.code.count;
            InstructionIndex cursor = program.code.begin;
            while (cursor != end) {
                const InstructionIndex address = cursor++;
                const auto &instruction = instruction_at(address);
                if (instruction.operation == Operation::group_and || instruction.operation == Operation::group_or) {
                    groups.push_back({address, kNoInstruction, kNoInstruction});
                    continue;
                }
                bool active = evaluate_rule(instruction) != instruction.inverted;
                InstructionIndex witness = address;
                while (!groups.empty()) {
                    auto &group = groups.back();
                    const auto &head = instruction_at(group.head);
                    if (group.first_witness == kNoInstruction) {
                        group.first_witness = witness;
                    }
                    if (!active &&
                        (group.rejected_witness == kNoInstruction ||
                         (!instruction_at(group.rejected_witness).has_hint && instruction_at(witness).has_hint))) {
                        group.rejected_witness = witness;
                    }
                    const bool is_and = head.operation == Operation::group_and;
                    const bool decided = is_and ? (group.rejected_witness != kNoInstruction &&
                                                   (!explain || instruction_at(group.rejected_witness).has_hint ||
                                                    head.last_hint == kNoInstruction || cursor > head.last_hint))
                                                : active;
                    if (!decided && cursor < head.end) {
                        break;
                    }
                    cursor = head.end;
                    if (is_and) {
                        active = group.rejected_witness == kNoInstruction;
                    }
                    if (is_and || !active) {
                        witness =
                            group.rejected_witness == kNoInstruction ? group.first_witness : group.rejected_witness;
                    }
                    groups.pop_back();
                }
                if (groups.empty()) {
                    const auto &selected = instruction_at(witness);
                    return {active,
                            condition_uid,
                            {selected.group_uid, selected.rule_index},
                            !active && explain && selected.has_hint};
                }
            }
            reject(condition_uid, context.author.uid, "empty-condition");
        }

    } // namespace

    Result evaluate(definition::Index index, const Context &context, Scratch &scratch, bool explain) {
        const auto &config = *context.session.config;
        const auto &program = config.conditions.programs[index];
        return execute(config, program, context, scratch, explain);
    }

} // namespace serakki::condition
