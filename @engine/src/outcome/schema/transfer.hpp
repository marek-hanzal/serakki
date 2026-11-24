#pragma once

#include "definition/schema/reference.hpp"
#include "outcome/schema/compiled.hpp"

namespace serakki::outcome {

/* Copies a captured Counter state to the subject's replacement. */
struct Transfer {
    /* Counter whose value and bounds must be captured and restored. */
    Compiled<definition::Reference> counter = definition::Reference{};
};

}
