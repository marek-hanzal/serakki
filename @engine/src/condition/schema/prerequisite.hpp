#pragma once

#include "condition/schema/instruction_index.hpp"
#include "definition/schema/reference.hpp"

namespace serakki::condition {

    /*
     * A numeric rule requires a value on its Counter subject. A missing value
     * blocks the Condition before boolean evaluation, even for a skipped branch.
     */
    struct Prerequisite {
        /* Counter definition whose value must exist on the subject. */
        definition::Reference counter{};

        /* Absolute address of the numeric rule that can explain the block. */
        InstructionIndex instruction = kNoInstruction;
    };

} // namespace serakki::condition
