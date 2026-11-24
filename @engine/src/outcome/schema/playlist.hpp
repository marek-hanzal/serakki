#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::outcome {

    /* Changes the Session's playlist selection. Playback belongs to the host. */
    struct Playlist {
        /* UID admitted against the playlist catalog at Construct. */
        uid::Uid playlist_uid = 0;
    };

} // namespace serakki::outcome
