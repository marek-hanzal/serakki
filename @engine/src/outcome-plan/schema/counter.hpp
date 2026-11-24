#pragma once

#include "counter/schema/value.hpp"
#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::outcome::plan {

    /* Applies a signed Counter delta to the exact Self captured during selection. */
    struct Counter {
        /* Identity checked against the live Session before writing. */
        serakki::identity::Identity owner_id = 0;

        /* Item definition UID carried by the change Record. */
        serakki::uid::Uid owner_uid = 0;

        /* Counter definition that names the value to adjust. */
        definition::Reference counter{};

        /* Amount to add under the Counter's live bounds. */
        serakki::counter::Value delta{};
    };

} // namespace serakki::outcome::plan
