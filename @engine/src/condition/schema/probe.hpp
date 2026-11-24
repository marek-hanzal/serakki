#pragma once

#include "condition/schema/rule_index.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::condition {

    /*
     * A context requirement checked before walking the boolean tree. It applies
     * even if evaluation would skip the branch that declared it.
     */
    struct Probe {
        enum class Kind : std::uint8_t { origin, counter };

        /* Require an admitted Board origin or a live Counter subject. */
        Kind kind = Kind::origin;

        /* Counter mentioned by a subject failure. Origin probes leave this zero. */
        uid::Uid counter_uid = 0;

        /* Authored parent group of the rule that requires this context. */
        uid::Uid group_uid = 0;

        /* Position of that rule within its group. */
        RuleIndex rule_index = kNoRule;
    };

} // namespace serakki::condition
