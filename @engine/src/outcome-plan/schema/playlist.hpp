#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::outcome::plan {

    /* Selects the active playlist during application. */
    struct Playlist {
        /* Compiled playlist UID passed to the Session writer. */
        serakki::uid::Uid playlist_uid = 0;
    };

} // namespace serakki::outcome::plan
