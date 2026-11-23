#pragma once

#include "kernel/types.hpp"

#include <cstdint>

namespace serakki::condition {

/*
 * One open AND or OR group on the evaluation stack. The addresses refer to
 * instructions in the compiled Condition, including when witnesses come
 * from nested groups.
 */
struct Group {
    /* Instruction that opens the group and gives its end address. */
    std::uint32_t head = 0;

    /* First child witness, used when the group's decision needs no rejection. */
    std::uint32_t first_witness = neon::kNoDef;

    /* Preferred rejected witness. A rule with a hint can replace one without it. */
    std::uint32_t rejected_witness = neon::kNoDef;
};

}
