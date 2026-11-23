#pragma once

#include "definition/schema/def_ref.hpp"
#include "outcome/schema/compiled.hpp"

namespace serakki::outcome {

/* Replaces captured Self in its cell with an Item of another definition. */
struct Replace {
    /* Definition of the Item to place at the captured location. */
    Compiled<neon::DefRef> item = neon::DefRef{};
};

}
