#pragma once

#include "board-view/schema/view.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::board::view {

    /*
     * Builds one live Board in Item order. Each actor gets its current Job
     * progress, material and shortcut availability from the same Session.
     */
    [[nodiscard]] View build(
        serakki::session::Session &session,
        serakki::identity::Identity space_id,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::board::view
