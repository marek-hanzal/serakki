#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace serakki::space::navigation {

/*
 * Makes an already initialized Space current by its runtime identity.
 * Command settlement updates history and records the final transition.
 */
void select(serakki::runtime::Runtime &runtime, serakki::identity::Identity space);

}
