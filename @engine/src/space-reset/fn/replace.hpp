#pragma once

#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::space::reset {

    /* Replaces a Space's layout and initial Items within the caller's transaction. */
    void replace(
        serakki::session::Session &session,
        serakki::slot::Slot space_slot,
        definition::Index new_def_idx,
        serakki::record::Records &records,
        serakki::uid::Uid home_uid
    );

} // namespace serakki::space::reset
