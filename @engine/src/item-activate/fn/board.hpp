#pragma once

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::item::reference {
    struct Reference;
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

namespace serakki::item::activate {

    /*
     * Invokes a Board Action against a semantic Item reference in the active
     * Space. The Item must have exactly one Recipe, which must be visible.
     * Returns the started Job or reports the deciding refusal. The caller owns
     * the transaction and publication.
     */
    [[nodiscard]] serakki::job::state::JobState board(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Reference &item_reference,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::item::activate
