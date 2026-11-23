#pragma once

#include "outcome/schema/fault.hpp"

namespace serakki::outcome {

/* A malformed operation whose gate can leave the fault unreachable. */
struct Invalid {
    /* Diagnostic to use if this effect is selected. */
    Fault fault{};
};

}
