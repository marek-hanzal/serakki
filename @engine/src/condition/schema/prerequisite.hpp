#pragma once

#include "definition/schema/def_ref.hpp"
#include "kernel/types.hpp"

#include <cstdint>

namespace serakki::condition {

/*
 * A numeric rule requires a value on its Counter subject. A missing value
 * blocks the Condition before boolean evaluation, even for a skipped branch.
 */
struct Prerequisite {
    /* Counter definition whose value must exist on the subject. */
    neon::DefRef counter{};

    /* Absolute address of the numeric rule that can explain the block. */
    std::uint32_t instruction = neon::kNoDef;
};

}
