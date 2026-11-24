#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::space::reset {

    /*
     * Rebuilds an initialized Space identified by its runtime identity,
     * using an exact definition UID. The reset retires the old Board contents
     * and records their removal in the caller's transaction.
     */
    void execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::identity::Identity space,
        serakki::uid::Uid definition_uid
    );

} // namespace serakki::space::reset
