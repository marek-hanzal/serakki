#pragma once

#include "contact/schema/target.hpp"
#include "group/schema/membership.hpp"

#include <cstdint>
#include <limits>
#include <vector>

namespace serakki::contact {

    /* Selector lookup for one rule owner and direction. Lower positions win. */
    struct Row {
        static constexpr auto kNoRule = std::numeric_limits<std::uint32_t>::max();

        /* First rule per Item selector, sorted by opposing Item index. */
        std::vector<Target> item_rules;

        /* First rule per Group index, allocated only for owners with Group selectors. */
        std::vector<std::uint32_t> group_rules;

        /* Lets lookup visit only Groups which the opposing Item has and a rule selects. */
        group::Membership::Mask groups = 0;

        /* First Any rule. Later rules in this direction cannot win. */
        std::uint32_t any_rule = kNoRule;
    };

} // namespace serakki::contact
