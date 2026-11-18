#include "condition/service/conditions.hpp"

#include "game_error/error/failure.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <optional>
#include <stdexcept>

namespace serakki {
    namespace {
        struct FailureDetails {
            DefinitionId counter = 0, group = 0, space = 0, atmosphere = 0, phase = 0;
        };

        const BoardLocation &admitted_origin(const FrameFacts &facts) {
            if (!facts.origin)
                throw std::logic_error(
                    "A spatial primitive reached execution before origin admission."
                );
            return *facts.origin;
        }

        const SelfReceipt &admitted_self(const std::optional<SelfReceipt> &self) {
            if (!self)
                throw std::logic_error(
                    "A Counter primitive reached execution before Self admission."
                );
            return *self;
        }

        // Success never constructs wire data. An admission failure materializes only its
        // cold payload, preserving the public domain fields and their authored witness.
        class Admission {
          public:
            Admission(DefinitionId condition, const FrameFacts &facts)
                : condition_(condition), facts_(facts) {
            }

            [[noreturn]] void reject(
                const char *reason,
                RuleWitness witness = {},
                FailureDetails details = {}
            ) const {
                std::vector<FailureReference> data{
                    {FailureField::definitions_uid, facts_.author.uid},
                    {FailureField::condition_uid, condition_}};
                if (witness.group_uid)
                    data.emplace_back(FailureField::ruleset_uid, witness.group_uid);
                if (witness.rule_index != missing_catalog_slot)
                    data.emplace_back(FailureField::rule_index, witness.rule_index);
                data.emplace_back(FailureField::reason, reason);
                if (details.group)
                    data.emplace_back(FailureField::group_uid, details.group);
                if (details.space)
                    data.emplace_back(FailureField::space_uid, details.space);
                if (details.counter)
                    data.emplace_back(FailureField::counter_uid, details.counter);
                if (details.atmosphere)
                    data.emplace_back(FailureField::atmosphere_uid, details.atmosphere);
                if (details.phase)
                    data.emplace_back(FailureField::phase_uid, details.phase);
                throw Failure(
                    FailureTag::condition,
                    std::move(data),
                    "Condition evaluation failed."
                );
            }

            void origin(RuleWitness witness, const Catalog &catalog) const {
                if (!facts_.origin)
                    reject("missing-origin", witness);
                const auto room = facts_.context.find_room(facts_.origin->space);
                if (!room) {
                    std::vector<FailureReference> data;
                    if (facts_.origin->space)
                        data.emplace_back(FailureField::space, facts_.origin->space);
                    throw Failure(
                        FailureTag::space,
                        std::move(data),
                        "Condition origin Space is missing."
                    );
                }
                const auto &geometry =
                    catalog.space_at(facts_.context.room_active_definition(*room));
                if (!geometry.contains({facts_.origin->x, facts_.origin->y}))
                    reject("invalid-origin", witness);
            }

            [[noreturn]] void fault(
                const ProgramFault &fault,
                const AdmissionProbe &probe,
                const ConditionInstruction *instruction,
                const Catalog &catalog
            ) const {
                const RuleWitness witness{probe.group_uid, probe.rule_index};
                FailureDetails details;
                if (instruction)
                    if (const auto *environment = std::get_if<EnvironmentTest>(
                            &catalog.condition_operand(instruction->operand)
                        )) {
                        details.space = environment->named_room.uid;
                        details.atmosphere = environment->environment.uid;
                        details.phase = environment->phase.uid;
                    }
                switch (fault.reason) {
                case FaultReason::invalid_data:
                    throw Failure(FailureCode::runtime, fault.message);
                case FaultReason::empty_group:
                    reject("empty-ruleset", witness);
                case FaultReason::missing_item:
                    throw Failure(
                        FailureTag::item,
                        {{FailureField::item_uid, fault.reference}},
                        "Condition Item definition is missing."
                    );
                case FaultReason::missing_group:
                    details.group = fault.reference;
                    reject("missing-group", witness, details);
                case FaultReason::missing_space:
                    details.space = fault.reference;
                    reject("missing-space", witness, details);
                case FaultReason::missing_atmosphere:
                    reject("missing-atmosphere", witness, details);
                case FaultReason::missing_phase:
                    reject("missing-atmosphere-phase", witness, details);
                }
                std::unreachable();
            }

          private:
            DefinitionId condition_;
            const FrameFacts &facts_;
        };

        bool population_matches(const PopulationTest &test, const FrameFacts &facts) {
            const auto &origin = admitted_origin(facts);
            if (!test.maximum && test.minimum.value_or(0) == 0)
                return true;
            const auto count =
                facts.population.population_count(test.query.selector, test.query.reach, origin);
            return (!test.minimum || count >= *test.minimum) &&
                   (!test.maximum || count <= *test.maximum);
        }

        bool neighborhood_matches(
            const NeighborhoodTest &test,
            const FrameFacts &facts,
            const Catalog &catalog
        ) {
            if (!test.cells.count)
                return false;
            const auto &origin = admitted_origin(facts);
            const auto room = facts.population.find_room(origin.space);
            if (test.occupancy_only && (!room || facts.population.board_indexed(*room))) {
                std::uint16_t window = 0;
                if (room)
                    for (int dy = -1; dy <= 1; ++dy) {
                        const auto y = static_cast<int>(origin.y) + dy;
                        if (y < 0 || y >= 64)
                            continue;
                        const auto row =
                            facts.population.occupied_row(*room, static_cast<std::uint8_t>(y));
                        const auto nearby = origin.x == 0 ? row << 1U : row >> (origin.x - 1U);
                        window |= static_cast<std::uint16_t>(
                            (nearby & 7U) << static_cast<unsigned>((dy + 1) * 3)
                        );
                    }
                return (window & test.required) == test.required && (window & test.empty) == 0;
            }
            std::array<const NeighborhoodCell *, 9> final{};
            for (const auto &cell : catalog.neighborhood(test.cells))
                final[static_cast<std::size_t>((cell.dy + 1) * 3 + cell.dx + 1)] = &cell;
            for (const auto *cell : final) {
                if (!cell)
                    continue;
                const auto x = static_cast<std::int64_t>(origin.x) + cell->dx;
                const auto y = static_cast<std::int64_t>(origin.y) + cell->dy;
                const bool match = room && x >= 0 && y >= 0 &&
                                   facts.population.cell_matches(
                                       *room,
                                       static_cast<std::uint64_t>(x),
                                       static_cast<std::uint64_t>(y),
                                       cell->empty ? Selector{} : cell->selector
                                   );
                if (cell->empty ? match : !match)
                    return false;
            }
            return true;
        }

        bool environment_matches(
            const EnvironmentTest &test,
            const FrameFacts &facts,
            const Catalog &catalog
        ) {
            const auto room = test.named_room.uid
                                  ? facts.context.find_address(0, test.named_room.uid)
                                  : facts.context.find_room(admitted_origin(facts).space);
            if (!room || facts.context.effective_atmosphere(*room).uid != test.environment.uid)
                return false;
            if (!test.phase.uid)
                return true;
            const auto &phases = catalog.atmosphere_at(test.environment.slot).phases;
            if (phases.empty())
                return false;
            const auto now = facts.population.time().units();
            auto phase = phases.size() - 1;
            for (auto cursor = phases.size(); cursor != 0; --cursor)
                if (phases[cursor - 1].time.units() <= now) {
                    phase = cursor - 1;
                    break;
                }
            return phase == test.phase.slot;
        }

        bool primitive(
            const ConditionInstruction &instruction,
            const FrameFacts &facts,
            const std::optional<SelfReceipt> &self,
            const Catalog &catalog
        ) {
            const auto &value = catalog.condition_operand(instruction.operand);
            switch (instruction.code) {
            case ConditionCode::presence: {
                const auto &test = std::get<PresenceTest>(value);
                const auto &subject = admitted_self(self);
                return subject.world.has_counter(subject.item, test.counter.slot);
            }
            case ConditionCode::number: {
                const auto &test = std::get<NumberTest>(value);
                const auto &subject = admitted_self(self);
                const auto receipt = subject.world.counter_value(subject.item, test.counter.slot);
                if (!receipt)
                    throw std::logic_error(
                        "A pinned numeric prerequisite changed during Condition evaluation."
                    );
                const auto units = receipt->units();
                return (!test.minimum ||
                        (test.minimum_inclusive ? units >= test.minimum->units()
                                                : units > test.minimum->units())) &&
                       (!test.maximum || (test.maximum_inclusive ? units <= test.maximum->units()
                                                                 : units < test.maximum->units()));
            }
            case ConditionCode::clock: {
                const auto &test = std::get<ClockTest>(value);
                const auto time = facts.population.time().units();
                return test.minimum.units() <= test.maximum.units()
                           ? time >= test.minimum.units() && time <= test.maximum.units()
                           : time >= test.minimum.units() || time <= test.maximum.units();
            }
            case ConditionCode::population:
                return population_matches(std::get<PopulationTest>(value), facts);
            case ConditionCode::neighborhood:
                return neighborhood_matches(std::get<NeighborhoodTest>(value), facts, catalog);
            case ConditionCode::room: {
                const auto room = facts.context.find_room(admitted_origin(facts).space);
                return room && facts.context.room_active_definition(*room) ==
                                   std::get<RoomTest>(value).room.slot;
            }
            case ConditionCode::environment:
                return environment_matches(std::get<EnvironmentTest>(value), facts, catalog);
            case ConditionCode::every:
            case ConditionCode::some:
                throw std::logic_error("A group reached the primitive Condition executor.");
            }
            std::unreachable();
        }

        ConditionResult
        result(DefinitionId uid, bool active, const ConditionInstruction &witness, bool explain) {
            return {active,
                    uid,
                    {witness.group_uid, witness.rule_index},
                    !active && explain && witness.hint};
        }
    } // namespace

    Conditions::Conditions(const Catalog &catalog) : catalog_(catalog) {
        std::uint32_t depth = 0;
        for (const auto &item : catalog.items())
            for (const auto condition : item.conditions)
                depth = std::max(depth, catalog.condition_at(condition).stack_depth);
        groups_.reserve(depth);
    }

    ConditionResult
    Conditions::evaluate(CatalogReference condition, const FrameFacts &facts, bool explain) {
        const auto *program = condition.found() ? &catalog_.condition_at(condition.slot) : nullptr;
        if (program && (program->owner != facts.author.slot || program->uid != condition.uid))
            program = nullptr;
        return execute(program, condition.uid, facts, explain);
    }

    ConditionResult Conditions::evaluate(DefinitionId uid, const FrameFacts &facts, bool explain) {
        return execute(catalog_.condition(facts.author.slot, uid), uid, facts, explain);
    }

    ConditionResult Conditions::execute(
        const ConditionProgram *program,
        DefinitionId uid,
        const FrameFacts &facts,
        bool explain
    ) {
        const Admission admission(uid, facts);
        auto self = facts.self;
        if (self) {
            const auto identity = self->world.item_id(self->item);
            if (!identity || identity != facts.subject_id)
                admission.reject("invalid-subject");
        }
        if (!facts.author.found())
            throw Failure(
                FailureTag::item,
                {{FailureField::item_uid, facts.author.uid}},
                "Condition Item definition is missing."
            );
        if (!program)
            admission.reject("missing-condition");
        const auto code = catalog_.code(program->code);
        const auto at = [&](std::uint32_t address) -> const ConditionInstruction & {
            return code[address - program->code.begin];
        };
        for (const auto &probe : catalog_.probes(program->probes)) {
            const RuleWitness witness{probe.group_uid, probe.rule_index};
            if (probe.kind == ProbeKind::fault) {
                const auto *instruction =
                    probe.instruction >= program->code.begin &&
                            probe.instruction - program->code.begin < code.size()
                        ? &at(probe.instruction)
                        : nullptr;
                admission.fault(catalog_.fault(probe.operand), probe, instruction, catalog_);
            }
            if (probe.kind == ProbeKind::origin) {
                admission.origin(witness, catalog_);
                continue;
            }
            const auto &operand = catalog_.condition_operand(probe.operand);
            const auto counter = std::holds_alternative<PresenceTest>(operand)
                                     ? std::get<PresenceTest>(operand).counter
                                     : std::get<NumberTest>(operand).counter;
            if (!self && facts.subject_id) {
                if (const auto handle = facts.population.find_item(facts.subject_id))
                    self.emplace(SelfReceipt{facts.population, *handle});
                else if (const auto contextual = facts.context.find_item(facts.subject_id))
                    self.emplace(SelfReceipt{facts.context, *contextual});
            }
            if (!self)
                admission.reject("missing-subject", witness, {.counter = counter.uid});
            if (!counter.found())
                admission.reject("missing-counter", witness, {.counter = counter.uid});
        }
        auto unavailable = missing_catalog_slot;
        for (const auto &prerequisite : catalog_.prerequisites(program->prerequisites)) {
            if (self->world.has_counter(self->item, prerequisite.counter.slot))
                continue;
            if (unavailable == missing_catalog_slot)
                unavailable = prerequisite.instruction;
            if (!explain || at(prerequisite.instruction).hint) {
                unavailable = prerequisite.instruction;
                break;
            }
        }
        if (unavailable != missing_catalog_slot)
            return result(uid, false, at(unavailable), explain);

        groups_.clear();
        const auto end = program->code.begin + program->code.count;
        auto cursor = program->code.begin;
        while (cursor != end) {
            const auto address = cursor++;
            const auto &instruction = at(address);
            if (instruction.code == ConditionCode::every ||
                instruction.code == ConditionCode::some) {
                groups_.push_back({address});
                continue;
            }
            bool active = primitive(instruction, facts, self, catalog_) != instruction.inverted;
            auto witness = address;
            while (!groups_.empty()) {
                auto &reduction = groups_.back();
                const auto &group = at(reduction.head);
                if (reduction.first == missing_catalog_slot)
                    reduction.first = witness;
                if (!active && (reduction.rejected == missing_catalog_slot ||
                                (!at(reduction.rejected).hint && at(witness).hint)))
                    reduction.rejected = witness;
                const bool every = group.code == ConditionCode::every;
                const bool decided = every ? reduction.rejected != missing_catalog_slot &&
                                                 (!explain || at(reduction.rejected).hint ||
                                                  group.last_hint == missing_catalog_slot ||
                                                  cursor > group.last_hint)
                                           : active;
                if (!decided && cursor < group.end)
                    break;
                cursor = group.end;
                if (every)
                    active = reduction.rejected == missing_catalog_slot;
                if (every || !active)
                    witness = reduction.rejected == missing_catalog_slot ? reduction.first
                                                                         : reduction.rejected;
                groups_.pop_back();
            }
            if (groups_.empty())
                return result(uid, active, at(witness), explain);
        }
        admission.reject("empty-condition");
    }
} // namespace serakki
