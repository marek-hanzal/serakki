#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::playlist {

    /* Selects a compiled playlist or zero for silence. */
    void select(serakki::session::Session &session, serakki::uid::Uid uid);

} // namespace serakki::playlist
