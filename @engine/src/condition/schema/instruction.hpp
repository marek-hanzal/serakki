#pragma once

#include "condition/schema/instruction_index.hpp"
#include "condition/schema/operation.hpp"
#include "condition/schema/rule_index.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <limits>

namespace serakki::condition {

    /*
     * One group or leaf in the compiled tree, in authored pre-order. Group
     * boundaries let evaluation skip branches once the result and hint are known.
     */
    struct Instruction {
        /* Group instructions have no entry in the catalog's operand table. */
        static constexpr std::uint32_t kNoOperand = std::numeric_limits<std::uint32_t>::max();

        /* Groups combine children. Leaves read a typed operand. */
        Operation operation = Operation::group_and;

        /* Negation inherited by this leaf after pushing group negation down the tree. */
        bool inverted = false;

        /* Whether this authored rule can explain a blocked gate to the player. */
        bool has_hint = false;

        /* Catalog operand index for a leaf. Groups carry no operand. */
        std::uint32_t operand_index = kNoOperand;

        /* Absolute instruction address immediately after the subtree. */
        InstructionIndex end = 0;

        /* Address of the last hint-bearing leaf that can explain this group. */
        InstructionIndex last_hint = kNoInstruction;

        /* Authored parent group used to identify this leaf in an explanation. */
        uid::Uid group_uid = 0;

        /* The leaf's position in its parent group. A root leaf has index zero. */
        RuleIndex rule_index = kNoRule;
    };

} // namespace serakki::condition
