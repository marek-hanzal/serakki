#pragma once

#include "definition/schema/reference.hpp"
#include "outcome/schema/compiled.hpp"

namespace serakki::outcome {

/* Replaces captured Self in its cell with an Item of another definition. */
struct Replace {
    /* Definition of the Item to place at the captured location. */
    Compiled<definition::Reference> item = definition::Reference{};
};

}
