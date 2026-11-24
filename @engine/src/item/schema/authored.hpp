#pragma once

#include "skb3-value/schema/value.hpp"

namespace serakki::item {

    /* Positional Item inputs borrow the Construct tree across the catalog compilation phases. */
    struct Authored {
        /* Board interaction and detail surface. */
        skb3::value::Value ui;

        /* Action to run when the player activates the Item. */
        skb3::value::Value trigger;

        /* Base Material and the Condition-driven alternatives of this Item. */
        skb3::value::Value artwork;

        /* Group memberships and initial Counter values for instances of this Item. */
        skb3::value::Value groups;
        skb3::value::Value counters;

        /* Conditions register before Recipes and Outcomes bind their local gates. */
        skb3::value::Value conditions;

        /* Recipe inputs register across the catalog before their Outcomes bind Orders. */
        skb3::value::Value production;

        /* Recurring Outcomes and opposing-Item rules bind after the Recipe pass. */
        skb3::value::Value intervals;
        skb3::value::Value interactions;
    };

} // namespace serakki::item
