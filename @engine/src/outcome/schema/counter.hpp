#pragma once

#include "counter/schema/value.hpp"
#include "definition/schema/reference.hpp"

namespace serakki::outcome {

    /* Adds a signed amount to a Counter on the Outcome's subject. */
    struct Counter {
        /* Definition of the Counter whose live value changes. */
        definition::Reference counter{};

        /* Amount added before enforcing the subject's Counter bounds. */
        serakki::counter::Value delta{};
    };

} // namespace serakki::outcome
