#pragma once

#include "config/schema/slice.hpp"
#include "definition/schema/index.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::condition {

    /*
     * One Item-owned Condition compiled from its authored rule tree. A program
     * points into shared Catalog tables. Evaluation reads live values through
     * a pinned context and uses the original rule positions for its witness.
     */
    struct Program {
        /* Authored Condition identity returned with a rule witness. */
        uid::Uid uid = 0;

        /* Authored Item definition used to bind gates and identify the owner in failures. */
        definition::Index owner_item = definition::kNoIndex;

        /* The flattened tree, with each group followed by its authored children. */
        config::Slice code{};

        /* Origin and subject checks that run before evaluating the tree. */
        config::Slice probes{};

        /* Numeric Counters that must exist even when a branch is short-circuited. */
        config::Slice prerequisites{};

        /* Deepest nested group count, used to size the Session's evaluation stack. */
        std::uint32_t stack_depth = 0;

        /* Required Counter indices below 64, for one membership check on the subject. */
        std::uint64_t prerequisite_mask = 0;

        /* False if any prerequisite lies outside the mask and requires the list. */
        bool prerequisites_fit_mask = true;
    };

} // namespace serakki::condition
