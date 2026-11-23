#pragma once

#include "identity/schema/identity.hpp"
#include "outcome-plan/schema/destination.hpp"

namespace neon {
struct DestSpec;
}

namespace serakki::outcome::plan {

struct Context;

/*
 * Resolves a destination's snapshot-dependent address. Previous reads the
 * pinned population mark. Parent and Inventory use the captured origin or
 * participant. The executor handles live Space lookup and initialization.
 */
[[nodiscard]] Destination destination(
    const neon::DestSpec &spec, const Context &context, serakki::identity::Identity self_id
);

}
