#pragma once

#include "definition/schema/reference.hpp"
#include "outcome/schema/compiled.hpp"

namespace serakki::outcome {

/* Rebuilds a Space instance from an authored layout. */
struct Reset {
    /* Definition that supplies the new layout and becomes active on the instance. */
    Compiled<definition::Reference> space = definition::Reference{};

    /* Creating definition of a Global Space. Omission selects the captured origin. */
    Compiled<definition::Reference> target_space = definition::Reference{};
};

}
