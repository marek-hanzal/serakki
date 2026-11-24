#pragma once

#include "definition/schema/reference.hpp"

namespace serakki::outcome {

    /* Replaces captured Self in its cell with an Item of another definition. */
    struct Replace {
        /* Definition of the Item to place at the captured location. */
        definition::Reference item{};
    };

} // namespace serakki::outcome
