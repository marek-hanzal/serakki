#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::retirement {

    /*
     * Identities and definition UIDs for a Job canceled by Item retirement.
     * Publication needs them after both the Job and its owner have left the World.
     */
    struct AbortedJob {
        serakki::identity::Identity space = 0;
        serakki::identity::Identity job_id = 0;
        serakki::identity::Identity owner_id = 0;
        serakki::uid::Uid owner_uid = 0;
        serakki::uid::Uid recipe_uid = 0;
    };

} // namespace serakki::retirement
