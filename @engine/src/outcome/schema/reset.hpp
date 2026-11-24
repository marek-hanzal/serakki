#pragma once

#include "definition/schema/reference.hpp"

namespace serakki::outcome {

    /* Rebuilds a Space instance from an authored layout. */
    struct Reset {
        /* Definition that supplies the new layout and becomes active on the instance. */
        definition::Reference space{};

        /* Creating definition of a Global Space. Omission selects the captured origin. */
        definition::Reference target_space{};
    };

} // namespace serakki::outcome
