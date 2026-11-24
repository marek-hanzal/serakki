#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::space::navigation {

    /*
     * Makes an already initialized Space current by its runtime identity.
     * Command settlement updates history and records the final transition.
     */
    void select(serakki::session::Session &session, serakki::identity::Identity space);

} // namespace serakki::space::navigation
