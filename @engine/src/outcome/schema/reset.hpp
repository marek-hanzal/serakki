#pragma once

#include "definition/schema/def_ref.hpp"
#include "outcome/schema/compiled.hpp"

namespace serakki::outcome {

/* Rebuilds a Space instance from an authored layout. */
struct Reset {
    /* Definition that supplies the new layout and becomes active on the instance. */
    Compiled<neon::DefRef> space = neon::DefRef{};

    /* Creating definition of a Global Space. Omission selects the captured origin. */
    Compiled<neon::DefRef> target_space = neon::DefRef{};
};

}
