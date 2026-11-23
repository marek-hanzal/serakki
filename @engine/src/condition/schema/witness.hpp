#pragma once

#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::condition {

/*
 * An authored rule selected during evaluation. Together with its Condition
 * UID it lets the host locate the rule and read its hint text.
 */
struct Witness {
    /* UID of the enclosing rule set, or zero if the rule has no enclosing set. */
    serakki::uid::Uid group_uid = 0;

    /* Rule index within its set, or kNoDef if no rule was selected. */
    std::uint32_t rule_index = neon::kNoDef;
};

}
