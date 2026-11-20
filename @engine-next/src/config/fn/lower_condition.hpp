#pragma once

#include "config/schema/condition_program.hpp"
#include "config/schema/core_config.hpp"

#include <cstdint>

namespace serakki::inline next {
    class Config;

    // Compiles an Item's Condition once every definition is indexed. Lowering
    // walks the tree in pre-order and stops at the first configuration fault,
    // which the program then raises on every evaluation after its earlier probes.
    [[nodiscard]] ConditionProgram lower_condition(const config::Condition &condition, std::uint32_t owner,
                                                   const Config &config);
} // namespace serakki::inline next
