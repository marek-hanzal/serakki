#pragma once

#include "catalog/schema/program_fault.hpp"
#include "catalog/schema/selector.hpp"
#include "counter/schema/counter.hpp"
#include "game_clock/schema/clock.hpp"

#include <cstdint>
#include <optional>
#include <variant>

namespace serakki {
    enum class ConditionCode : std::uint8_t {
        every,
        some,
        presence,
        number,
        clock,
        population,
        neighborhood,
        room,
        environment
    };

    struct ConditionInstruction {
        ConditionCode code = ConditionCode::every;
        bool inverted = false;
        bool hint = false;
        std::uint32_t operand = 0;
        // Instruction and admission addresses are absolute Catalog-pool indexes;
        // group ends are exclusive and never refer to a mutable runtime tree.
        std::uint32_t end = 0;
        std::uint32_t last_hint = missing_catalog_slot;
        DefinitionId group_uid = 0;
        std::uint32_t rule_index = missing_catalog_slot;
    };

    struct PresenceTest {
        CatalogReference counter;
    };

    struct NumberTest {
        CatalogReference counter;
        std::optional<CounterNumber> minimum, maximum;
        bool minimum_inclusive = true, maximum_inclusive = true;
    };

    struct ClockTest {
        Clock minimum, maximum;
    };

    struct PopulationTest {
        Query query;
        std::optional<std::uint64_t> minimum, maximum;
    };

    struct NeighborhoodCell {
        std::int8_t dx = 0, dy = 0;
        bool empty = false;
        Selector selector;
    };

    struct NeighborhoodTest {
        ProgramRange cells;
        std::uint16_t required = 0, empty = 0;
        bool occupancy_only = false;
    };

    struct RoomTest {
        CatalogReference room;
    };

    struct EnvironmentTest {
        CatalogReference environment;
        // Phase slots belong to this environment's authored phase vector.
        CatalogReference phase;
        CatalogReference named_room;
    };

    using ConditionOperand = std::variant<
        PresenceTest,
        NumberTest,
        ClockTest,
        PopulationTest,
        NeighborhoodTest,
        RoomTest,
        EnvironmentTest>;
    enum class ProbeKind : std::uint8_t { origin, counter, fault };

    struct AdmissionProbe {
        ProbeKind kind = ProbeKind::fault;
        std::uint32_t instruction = 0;
        // A fault uses the fault pool; other probes use the typed Condition pool.
        std::uint32_t operand = 0;
        DefinitionId group_uid = 0;
        std::uint32_t rule_index = missing_catalog_slot;
    };

    struct NumericPrerequisite {
        CatalogReference counter;
        std::uint32_t instruction = 0;
    };

    struct ConditionProgram {
        DefinitionId uid = 0;
        CatalogSlot owner = missing_catalog_slot;
        ProgramRange code, probes, prerequisites;
        std::uint32_t stack_depth = 0;
    };
} // namespace serakki
