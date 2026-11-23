#pragma once

#include "condition/schema/operation.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::condition {

/*
 * One group or leaf in the compiled tree, in authored pre-order. Group
 * boundaries let evaluation skip branches once the result and hint are known.
 */
struct Instruction {
    /* Groups combine children. Leaves read a typed operand. */
    Operation operation = Operation::group_and;

    /* Negation inherited by this leaf after pushing group negation down the tree. */
    bool inverted = false;

    /* Whether this authored rule can explain a blocked gate to the player. */
    bool has_hint = false;

    /* Catalog operand index for a leaf. Groups carry no operand. */
    std::uint32_t operand = neon::kNoDef;

    /* Absolute instruction address immediately after the subtree. */
    std::uint32_t end = 0;

    /* Last hint-bearing leaf in this group, or kNoDef if none can explain it. */
    std::uint32_t last_hint = neon::kNoDef;

    /* Authored parent group used to identify this leaf in an explanation. */
    uid::Uid group_uid = 0;

    /* The leaf's position in its parent group. A root leaf has index zero. */
    std::uint32_t rule_index = neon::kNoDef;
};

}
