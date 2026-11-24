#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::error {

    /* Identifies the one blocking Job in a production refusal. */
    struct SingleJobRef {
        /* Live Job identity encoded in the job_ids reference field. */
        identity::Identity id = 0;
    };

} // namespace serakki::error
