#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::item::reference {
    struct Board;
}

namespace serakki::job::state {
    struct JobState;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production::control {

    /*
     * Starts paid work through a Recipe's UI control. Resolves the observed
     * owner first, then checks that the Recipe can be controlled on that Item.
     * Job start performs payment inside the caller's transaction.
     */
    [[nodiscard]] serakki::job::state::JobState start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Board &owner,
        serakki::uid::Uid recipe_uid,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::production::control
