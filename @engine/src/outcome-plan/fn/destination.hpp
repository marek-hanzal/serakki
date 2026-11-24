#pragma once

#include "identity/schema/identity.hpp"
#include "outcome-plan/schema/destination.hpp"

namespace serakki::outcome {
    struct Destination;
}

namespace serakki::outcome::plan {

    struct Context;

    /*
     * Resolves a destination's snapshot-dependent address. Previous reads the
     * pinned population mark. Parent and Inventory use the captured origin or
     * participant. The executor handles live Space lookup and initialization.
     */
    [[nodiscard]] Destination destination(
        const outcome::Destination &spec,
        const Context &context,
        serakki::identity::Identity self_id
    );

} // namespace serakki::outcome::plan
