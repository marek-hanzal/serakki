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
    /* Available weighted branches in authored order for the current draw. */
    std::vector<const outcome::Choice *> eligible;
};

}
