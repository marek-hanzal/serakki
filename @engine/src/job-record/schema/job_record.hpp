#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::job::record {

    /*
     * A lifecycle transition of one Production run. The record keeps the Job's
     * identity, owner, Space and line available for publication after the live
     * Job or its owner has been removed.
     */
    struct JobRecord {
        enum class Kind : std::uint8_t {
            started,
            completed,
            owner_removed,
            cancelled,
        };

        /* Selects the published lifecycle event and, for an abort, its reason. */
        Kind kind = Kind::started;

        /* Space occupied by the owner when the transition happened. */
        serakki::identity::Identity space = 0;

        /* Session identities of the run and the Item doing the work. */
        serakki::identity::Identity job = 0;
        serakki::identity::Identity owner = 0;

        /* Definition of the owning Item and UID of the selected Production line. */
        serakki::uid::Uid item_uid = 0;
        serakki::uid::Uid recipe_uid = 0;
    };

} // namespace serakki::job::record
