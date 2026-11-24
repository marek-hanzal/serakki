#pragma once

#include "condition/schema/rule_index.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::condition {

    /*
     * An authored rule selected during evaluation. Together with its Condition
     * UID it lets the host locate the rule and read its hint text.
     */
    struct Witness {
        /* UID of the enclosing rule set, or zero if the rule has no enclosing set. */
        serakki::uid::Uid group_uid = 0;

        /* Position of the selected rule. kNoRule means there is no witness. */
        RuleIndex rule_index = kNoRule;
    };

} // namespace serakki::condition
