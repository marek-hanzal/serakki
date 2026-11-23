#pragma once

#include "uid/schema/uid.hpp"

namespace serakki::outcome::plan {

/* Selects the active playlist during application. */
struct Playlist {
    /* Compiled playlist UID passed to the Runtime writer. */
    serakki::uid::Uid playlist_uid = 0;
};

}
