#pragma once

#include "config/schema/slice.hpp"
#include "definition/schema/reference.hpp"
#include "outcome/schema/compiled.hpp"
#include "outcome/schema/form.hpp"

namespace serakki::outcome {

/*
 * Compiled Outcome of a Recipe, Interval or Contact participant. The owner
 * stores its Catalog index and the program describes which branches to read.
 */
struct Program {
    /* Optional outer Condition checked before selecting branches. */
    Compiled<definition::Reference> available = definition::Reference{};

    /* Tells the planner whether one branch or a weighted choice runs. */
    Compiled<Form> form = Form::sequence;

    /* Range of branches in authored order in the Catalog. */
    Compiled<config::Slice> choices = config::Slice{};

    /* An unguarded sequence of bound Counter adjustments can apply to live Self directly. */
    bool fast_direct_counters = false;
};

}
