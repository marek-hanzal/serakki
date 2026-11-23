#pragma once

#include "identity/schema/identity.hpp"
#include "counter/schema/value.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"

namespace serakki::outcome::plan {

/* Applies a signed Counter delta to the exact Self captured during selection. */
struct Counter {
    /* Identity checked against the live Session before writing. */
    serakki::identity::Identity owner_id = 0;

    /* Item definition UID carried by the change Record. */
    serakki::uid::Uid owner_uid = 0;

    /* Counter definition that names the value to adjust. */
    neon::DefRef counter{};

    /* Amount to add under the Counter's live bounds. */
    serakki::counter::Value delta{};
};

}
