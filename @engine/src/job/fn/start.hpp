#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::condition {
    struct Scratch;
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

namespace serakki::job {

    /*
     * Starts the selected Recipe on its live Item and captures the paid Job.
     * An Action can require the Recipe to be visible in the live snapshot.
     * The caller owns the savepoint and publication.
     */
    [[nodiscard]] state::JobState start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::slot::Slot owner_slot,
        definition::Index recipe_index,
        bool require_visible,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

    /*
     * Starts explicit Production by resolving the live owner and its Recipe
     * UID before admitting payment. The caller owns the savepoint and publication.
     */
    [[nodiscard]] state::JobState start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::identity::Identity owner_id,
        serakki::uid::Uid recipe_uid,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::job
