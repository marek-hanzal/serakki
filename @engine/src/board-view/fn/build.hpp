#pragma once

#include "board-view/schema/view.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::condition {
struct Scratch;
}

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::board::view {

/*
 * Builds one live Board in Item order. Each actor gets its current Job
 * progress, material and shortcut availability from the same Runtime.
 */
[[nodiscard]] View build(
    serakki::runtime::Runtime &runtime,
    serakki::identity::Identity space_id,
    serakki::condition::Scratch &conditions,
    serakki::production::input::Scratch &inputs
);

}
