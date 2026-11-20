#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>
#include <vector>

// A Condition compiled for evaluation. Negation is pushed down to the rules, so a
// group is ALL or ANY and a rule's value is its primitive XOR `inverted`; witness
// selection runs on this normalized tree. Nodes are in pre-order: a node's
// subtree ends at `end`.
namespace serakki::inline next {
    inline constexpr std::uint32_t no_index = ~std::uint32_t{0};

    // How far from an origin cell a query reaches, by Chebyshev distance d: the
    // whole origin Board, d = 0, d = 1, d ∈ {1, 2}, d = 2, d ≥ 1, or every Board.
    enum class Reach : std::uint8_t { board, self, adjacent, adjacent_or_two, two, away, world };

    // Every Item, one Item definition slot or one declared Group slot.
    struct Selector {
        enum class Kind : std::uint8_t { any, item, group };
        Kind kind = Kind::any;
        std::uint32_t slot = 0;
    };

    // A rule's place in its authored tree: its direct parent group (0 at the root)
    // and its index among that group's children; `no_index` names no rule.
    struct RuleWitness {
        Uid group_uid = 0;
        std::uint32_t rule_index = no_index;
    };

    struct PatternCell {
        std::int32_t dx = 0, dy = 0;
        // An empty expectation passes on any unoccupied, masked or off-Board cell.
        bool empty = false;
        Selector selector;
    };

    struct ConditionNode {
        enum class Kind : std::uint8_t { all, any, has_counter, counter, time, pattern, range, in_space, atmosphere_phase };
        Kind kind = Kind::all;
        bool inverted = false, hint = false;
        // One past the last node of this subtree.
        std::uint32_t end = 0;
        // Groups: the pre-order position of the last hinted rule of the subtree, or `no_index`.
        std::uint32_t last_hint = no_index;
        RuleWitness witness;

        // has-counter and counter: the Counter UID; bounds in Counter units.
        Uid counter_uid = 0;
        std::int32_t minimum = 0, maximum = 0;
        bool has_minimum = false, has_maximum = false, minimum_inclusive = true, maximum_inclusive = true;
        // time: inclusive bounds in clock units, wrapping over midnight when minimum > maximum.
        std::uint32_t time_minimum = 0, time_maximum = 0;
        // range: the counted selection and its count bounds.
        Selector selector;
        Reach reach = Reach::board;
        std::uint64_t count_minimum = 0, count_maximum = 0;
        bool has_count_minimum = false, has_count_maximum = false;
        // pattern: cells [cells_first, cells_first + cells_count) of the program, one per offset.
        std::uint32_t cells_first = 0, cells_count = 0;
        // in-space: the active Space definition; named atmosphere-phase: the creating one.
        Uid space_uid = 0;
        // atmosphere-phase: the atmosphere, its slot and the phase index, `no_index` for any phase.
        Uid atmosphere_uid = 0;
        std::uint32_t atmosphere = 0, phase = no_index;
        bool named_space = false;
    };

    // A configuration fault a Condition records when compiled and raises whenever it is evaluated.
    struct ConditionFault {
        enum class Kind : std::uint8_t {
            invalid_data,
            empty_ruleset,
            missing_item,
            missing_group,
            missing_space,
            missing_atmosphere,
            missing_atmosphere_phase
        };
        Kind kind = Kind::invalid_data;
        RuleWitness witness;
        // The missing reference; atmosphere-phase faults also report the rule's references.
        Uid reference = 0, space_uid = 0, atmosphere_uid = 0, phase_uid = 0;
    };

    // Checks that run before the tree, in rule pre-order: an origin admission for
    // the first spatial rule, a Self Counter declaration per Counter rule, and
    // the recorded fault, which is always last.
    struct ConditionProbe {
        enum class Kind : std::uint8_t { origin, counter, fault };
        Kind kind = Kind::origin;
        RuleWitness witness;
        Uid counter_uid = 0;
    };

    struct ConditionProgram {
        Uid uid = 0;
        // The Item definition whose Condition this is; only it may evaluate it.
        std::uint32_t owner = 0;
        std::vector<ConditionProbe> probes;
        ConditionFault fault;
        // Counter rules in pre-order: Self lacking one of their Counters makes the whole Condition inactive.
        std::vector<std::uint32_t> prerequisites;
        std::vector<ConditionNode> nodes;
        std::vector<PatternCell> cells;
    };
} // namespace serakki::inline next
