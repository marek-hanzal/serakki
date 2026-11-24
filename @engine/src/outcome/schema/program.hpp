#pragma once

#include "config/schema/slice.hpp"
#include "definition/schema/index.hpp"

#include <cstdint>

namespace serakki::outcome {

    /*
     * Compiled Outcome of a Recipe, Interval or Contact participant. The owner
     * stores its Catalog index and the program describes which branches to read.
     */
    struct Program {
        /* A single branch, a weighted draw with live branch gates, or a precomputed draw. */
        enum class Selection : std::uint8_t { single, gated, precomputed };

        /* Index of the author's optional outer Condition, checked before selecting branches. */
        definition::Index available_idx = definition::kNoIndex;

        /* Range of branches in authored order in the Catalog. */
        config::Slice choices{};

        /* First cumulative weight, used for precomputed selection. */
        definition::Index weights_begin = 0;

        /* Tells the planner which branch selection applies after the outer gate. */
        Selection selection = Selection::single;

        /* An unguarded sequence of bound Counter adjustments can apply to live Self directly. */
        bool fast_direct_counters = false;
    };

} // namespace serakki::outcome
