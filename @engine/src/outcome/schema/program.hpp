#pragma once

#include "config/schema/slice.hpp"
#include "definition/schema/index.hpp"
#include "outcome/schema/form.hpp"

namespace serakki::outcome {

/*
 * Compiled Outcome of a Recipe, Interval or Contact participant. The owner
 * stores its Catalog index and the program describes which branches to read.
 */
struct Program {
    /* Index of the author's optional outer Condition, checked before selecting branches. */
    definition::Index available_idx = definition::kNoIndex;

    /* Tells the planner whether one branch or a weighted choice runs. */
    Form form = Form::sequence;

    /* Range of branches in authored order in the Catalog. */
    config::Slice choices{};

    /* An unguarded sequence of bound Counter adjustments can apply to live Self directly. */
    bool fast_direct_counters = false;
};

}
