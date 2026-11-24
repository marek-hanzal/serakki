#pragma once

#include <vector>

namespace serakki::outcome {
    struct Choice;
}

namespace serakki::outcome::plan {

    /*
     * Reusable branch selection storage owned by one Session. Its pointers
     * borrow immutable Config rows during selection. A finished Plan owns its
     * effects and candidates independently of this capacity.
     */
    struct Scratch {
        /* Eligible branches after the first one, held in authored order for a gated draw. */
        std::vector<const outcome::Choice *> alternatives;
    };

} // namespace serakki::outcome::plan
