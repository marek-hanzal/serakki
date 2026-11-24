#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::space::navigation {

    /* Selects the current Space and journals the previous selection. */
    void set_current(serakki::session::Session &session, serakki::identity::Identity space);

    /* Updates the remembered Space used by navigation. */
    void set_previous(serakki::session::Session &session, serakki::identity::Identity space);

    /* Remembers the prior current Space if it survives navigation. */
    void settle(serakki::session::Session &session, serakki::identity::Identity original_current);

} // namespace serakki::space::navigation
