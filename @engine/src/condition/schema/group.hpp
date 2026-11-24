#pragma once

#include "condition/schema/instruction_index.hpp"

namespace serakki::condition {

    /*
     * One open AND or OR group on the evaluation stack. The addresses refer to
     * instructions in the compiled Condition, including when witnesses come
     * from nested groups.
     */
    struct Group {
        /* Instruction that opens the group and gives its end address. */
        InstructionIndex head = 0;

        /* First child witness, used when the group's decision needs no rejection. */
        InstructionIndex first_witness = kNoInstruction;

        /* Preferred rejected witness. A rule with a hint can replace one without it. */
        InstructionIndex rejected_witness = kNoInstruction;
    };

} // namespace serakki::condition
