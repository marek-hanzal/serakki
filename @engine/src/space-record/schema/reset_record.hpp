#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space::record {

    /*
     * Records that a Space was populated from a definition. The same payload
     * describes first initialization and resetting an existing Space. Its flag
     * lets Session publish the corresponding event.
     */
    struct ResetRecord {
        /* Session Space identity. An existing Space keeps this through reset. */
        serakki::identity::Identity space = 0;

        /* UID of the active definition whose Board layout and initial Items apply. */
        serakki::uid::Uid space_uid = 0;

        /* True on first population, false when an existing Space was reset. */
        bool initialization = false;
    };

} // namespace serakki::space::record
