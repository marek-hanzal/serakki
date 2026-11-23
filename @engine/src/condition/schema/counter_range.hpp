#pragma once

#include "counter/schema/value.hpp"
#include "definition/schema/def_ref.hpp"

#include <optional>

namespace serakki::condition {

/* Bounds on a Counter value whose presence was checked before evaluation. */
struct CounterRange {
    /* Definition of the Counter read on the subject. */
    neon::DefRef counter{};

    /* Lower bound, when supplied. */
    std::optional<counter::Value> minimum;

    /* Upper bound, when supplied. */
    std::optional<counter::Value> maximum;

    /* Whether equality at the lower bound passes. */
    bool minimum_inclusive = true;

    /* Whether equality at the upper bound passes. */
    bool maximum_inclusive = true;
};

}
