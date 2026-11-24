#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::production::skb3 {

    /*
     * Streams production status for one Item. Its Jobs and Recipes report
     * their own gates. Rule and material blockers follow authored order so
     * callers can locate the causes of a refused start.
     */
    void status(
        serakki::skb3::Writer &writer,
        serakki::session::Session &session,
        serakki::identity::Identity owner_id,
        serakki::condition::Scratch &condition_scratch,
        serakki::production::input::Scratch &input_scratch
    );

} // namespace serakki::production::skb3
