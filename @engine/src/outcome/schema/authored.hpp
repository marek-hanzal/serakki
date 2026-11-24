#pragma once

#include "skb3-value/schema/value.hpp"

namespace serakki::outcome {

    /*
     * Borrows the six fields of a positional Outcome from the Construct tree.
     * Recipes and contacts supply rows of their own. An Interval supplies the
     * same fields from its row after reading its UID and period.
     */
    struct Authored {
        /* Chooses which of the three body fields to compile. */
        skb3::value::Value kind;

        /* Condition on an entire plan or on one branch of a weighted set. */
        skb3::value::Value gate;

        /* Relative odds of this branch within a weighted set. */
        skb3::value::Value weight;

        /* Effects that a Sequence attempts in authored order. */
        skb3::value::Value sequence;

        /* Effect lists admitted by independent chance draws. */
        skb3::value::Value rolls;

        /* Branches eligible to compete in one weighted draw. */
        skb3::value::Value sets;
    };

} // namespace serakki::outcome
